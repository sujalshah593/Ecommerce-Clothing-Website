import Product from "../Models/Product.js";
import { homepage, listProducts, validSort } from "../Services/storefront.js";

export const getHomepage = async (req, res) => {
  const { targetGroup } = req.query;
  if (!["Men", "Boys"].includes(targetGroup)) {
    return res.status(400).json({ message: "Choose Men or Boys." });
  }
  try {
    const sections = await homepage(targetGroup);
    res.json({ targetGroup, sections });
  } catch {
    res.status(500).json({ message: "Unable to load the collection." });
  }
};

export const getProducts = async (req, res) => {
  const { targetGroup, category, subCategory, search, sort = "newest", inStock } = req.query;
  if (!validSort(sort) || [targetGroup, category, subCategory].some(
    value => value !== undefined && typeof value !== "string"
  )) return res.status(400).json({ message: "Invalid product filters." });

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 8));
  const filter = {};
  if (targetGroup) filter.targetGroup = targetGroup;
  if (category) filter.category = category;
  if (subCategory !== undefined) filter.subCategory = subCategory || { $in: [null, ""] };
  if (inStock === "1") filter.countInStock = { $gt: 0 };
  if (typeof search === "string" && search.trim()) {
    const escaped = search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.name = { $regex: escaped, $options: "i" };
  }

  try {
    const result = await listProducts(filter, sort, page, limit);
    if (req.query.facets === "1" && targetGroup) {
      result.categories = await Product.distinct("category", { targetGroup });
    }
    res.json(result);
  } catch {
    res.status(500).json({ message: "Failed to fetch Products" });
  }
};

export const getProductById = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: "Product not found" });
    res.json(product);
  } catch {
    res.status(500).json({ message: "Failed to fetch Product" });
  }
};
