import Product from "../Models/Product.js";
import Order from "../Models/Order.js";

const card = {
  name: 1, price: 1, image: 1, rating: 1, category: 1, subCategory: 1,
  targetGroup: 1, createdAt: 1, countInStock: 1,
};
const newest = { createdAt: -1, _id: -1 };
const sorts = new Map([
  ["newest", newest], ["default", newest],
  ["priceAsc", { price: 1, _id: 1 }], ["priceDesc", { price: -1, _id: 1 }],
  ["nameAsc", { name: 1, _id: 1 }], ["nameDesc", { name: -1, _id: 1 }],
  ["bestSellers", { sold: -1, ...newest }],
]);

// COD remains pending even after delivery in the current order workflow.
function completedSales(filter) {
  return [
    { $match: {
      status: "Delivered",
      $or: [
        { isPaid: true, paymentStatus: "paid" },
        { paymentMethod: "COD", paymentStatus: { $in: ["pending", null] } },
      ],
    } },
    { $unwind: "$orderItems" },
    { $match: {
      "orderItems.status": { $nin: ["Cancelled", "Canceled", "Returned", "Refunded"] },
      "orderItems.qty": { $gt: 0 },
    } },
    { $group: {
      _id: "$orderItems.product",
      sold: { $sum: { $max: [0, { $subtract: [
        "$orderItems.qty",
        { $add: [
          { $max: [0, { $ifNull: ["$orderItems.cancelledQty", 0] }] },
          { $max: [0, { $ifNull: ["$orderItems.returnedQty", 0] }] },
        ] },
      ] }] } },
    } },
    { $match: { sold: { $gt: 0 } } },
    { $lookup: { from: Product.collection.name, localField: "_id", foreignField: "_id", as: "product" } },
    { $unwind: "$product" },
    { $replaceRoot: { newRoot: { $mergeObjects: ["$product", { sold: "$sold" }] } } },
    { $match: filter },
  ];
}

function ranked(filter, sort, tail) {
  const order = sorts.get(sort);
  if (sort === "bestSellers") {
    return Order.aggregate([...completedSales(filter), { $sort: order }, ...tail]);
  }
  return Product.aggregate([{ $match: filter }, { $sort: order }, ...tail]);
}

export async function listProducts(filter, sort, page, limit) {
  const [result] = await ranked(filter, sort, [
    { $facet: {
      products: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: card }],
      count: [{ $count: "total" }],
    } },
  ]);
  const total = result.count[0]?.total || 0;
  return { products: result.products, page, pages: Math.ceil(total / limit), total };
}

export function validSort(sort) {
  return sorts.has(sort);
}

// Rank clothing types by distinct available styles, not by units of one SKU.
// Older records use category directly instead of Apparel + subCategory.
async function topCategories(filter) {
  return Product.aggregate([
    { $match: { ...filter, category: { $type: "string", $ne: "" } } },
    { $group: {
      _id: { category: "$category", subCategory: { $ifNull: ["$subCategory", ""] } },
      styles: { $sum: 1 },
    } },
    { $sort: { styles: -1, "_id.category": 1, "_id.subCategory": 1 } },
    { $limit: 3 },
  ]);
}

const preview = [{ $limit: 4 }, { $project: card }];

export async function homepage(targetGroup) {
  const filter = { targetGroup, countInStock: { $gt: 0 } };
  const [newestItems, best, groups] = await Promise.all([
    ranked(filter, "newest", preview),
    ranked(filter, "bestSellers", preview),
    topCategories(filter),
  ]);

  // Select only from the true top four of each ranking. Give shared styles
  // to their higher-ranked row, keeping a sole sales leader in Best Sellers.
  const arrivals = newestItems.filter((item, index) => {
    const salesRank = best.findIndex(other => other._id.equals(item._id));
    return salesRank === -1 || salesRank > index;
  });
  if (!arrivals.length && newestItems.length) {
    arrivals.push(newestItems.find(item => !item._id.equals(best[0]._id)) || newestItems[0]);
  }
  const sellers = best.filter(item => best.length === 1 ||
    !arrivals.some(other => other._id.equals(item._id)));
  const used = [...newestItems, ...best].map(item => item._id);
  const categories = await Promise.all(groups.map(async ({ _id: { category, subCategory } }) => {
    const criteria = { ...filter, category, subCategory: subCategory || { $in: [null, ""] } };
    const unused = await ranked({ ...criteria, _id: { $nin: used } }, "newest", preview);
    return {
      title: subCategory || category,
      sort: "newest", category, subCategory,
      products: unused.length ? unused : await ranked(criteria, "newest", preview),
    };
  }));
  return [
    { title: "New Arrivals", sort: "newest", products: arrivals },
    { title: "Best Sellers", sort: "bestSellers", products: sellers },
    ...categories,
  ].filter(section => section.products.length);
}
