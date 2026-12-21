import AdminDialog from "./AdminDialog";
import AdminProductImage from "./AdminProductImage";
import { useEffect, useState } from "react";
import { Search, Plus, Edit2, Trash2, Eye } from "lucide-react";
import api from "../../api/axios.js";
import { Link } from "react-router-dom";
import Pagination from "../../components/Pagination.jsx";

const ProductsPage = () => {
  const [products, setProducts] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const pageSize = 8;

  useEffect(() => {
    api.get("/admin/products").then((res) => setProducts(res.data));
  }, []);

  const deleteHandler = async (id) => {
    if (!window.confirm("Delete product?")) return;
    await api.delete(`/admin/products/${id}`);
    setProducts((prev) => prev.filter((p) => p._id !== id));
  };

  const updateHandler = async (event) => {
    event.preventDefault();
    if (saving) return;
    const { name, price, image } = Object.fromEntries(new FormData(event.currentTarget));
    if (!name.trim() || !price) {
      setEditError("Enter a name and price.");
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.put("/admin/products/" + editing._id, {
        name,
        price: Number(price),
        image,
      });
      setProducts((prev) => prev.map((x) => (x._id === editing._id ? data : x)));
      setEditing(null);
    } catch (error) {
      setEditError(error.userMessage || "Unable to save product changes.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = products.filter(
      (p) =>
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p._id.toLowerCase().includes(searchTerm.toLowerCase())
    );
  const paginatedProducts = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="admin-page products-page space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-serif font-bold text-[#111111] text1">Products</h1>
          <p className="text-slate-500 mt-2 text">Manage your product inventory</p>
        </div>
        <Link
          to="/admin/add-product"
          className="inline-flex items-center gap-2 rounded-lg bg-[#A8C7F0] px-4 py-3 text-sm font-semibold text-[#382A3A] transition-colors hover:bg-[#8FB8EC]"
        >
          <Plus size={18} />
          Add Product
        </Link>
      </div>

      <div className="relative">
        <Search className="absolute font-serif left-4 top-1/2 -translate-y-1/2 text-[#111111]" />
        <input aria-label="Search products"
          value={searchTerm}
          onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
          placeholder="Search by name or id..."
          className="w-full pl-12 font-serif pr-4 py-3 bg-[#FFFAF3] border text border-slate-700 rounded-lg text-[#111111]"
        />
      </div>

      <div className="bg-[#FFFAF3] font-serif rounded-lg border border-slate-700 admin-list overflow-hidden">
        <table className="admin-records w-full">
          <thead className="bg-[#FFFAF3] text1">
            <tr>
              <th className="px-6 py-4 text-left">Image</th>
              <th className="px-6 py-4 text-left">Name</th>
              <th className="px-6 py-4 text-left">Category</th>
              <th className="px-6 py-4 text-left">Price</th>
              <th className="px-6 py-4 text-left">Stock</th>
              <th className="px-6 py-4 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paginatedProducts.map((p) => (
              <tr
                key={p._id}
                className="border-b text border-slate-700 hover:bg-slate-700/50"
              >
                <td data-label="Image" className="px-6 py-4">
                  <AdminProductImage src={p.image} className="w-10 h-10 object-cover rounded-md" />
                </td>
                <td data-label="Name" className="px-6 py-4">{p.name}</td>
                <td data-label="Category" className="px-6 py-4">{p.category || "-"}</td>
                <td data-label="Price" className="px-6 py-4">₹{p.price}</td>
                <td data-label="Stock" className="px-6 py-4">{p.countInStock}</td>
                <td data-label="Actions" className="px-6 py-4 flex gap-3">
                  <Link to={"/product/" + p._id} aria-label={"View " + p.name}><Eye size={18} /></Link>
                  <button aria-label={"Edit " + p.name} onClick={() => { setEditError(""); setEditing(p); }}>
                    <Edit2 size={16} />
                  </button>
                  <button aria-label={"Delete " + p.name} onClick={() => deleteHandler(p._id)}>
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-6 text-center">No products found.</p>}
      </div>
      <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setCurrentPage} label="products" />
      {editing && (
        <AdminDialog label="Edit product" onDismiss={() => setEditing(null)} busy={saving}>
          <form className="admin-dialog-panel admin-edit" onSubmit={updateHandler}>
            <h2>Edit product</h2>
            <label>Name<input name="name" defaultValue={editing.name} required /></label>
            <label>Price (INR)<input name="price" type="number" step="any" defaultValue={editing.price} required /></label>
            <label>Image URL<input name="image" defaultValue={editing.image || ""} /></label>
            {editError && <p role="alert">{editError}</p>}
            <div className="flex gap-3 justify-end">
              <button type="button" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
            </div>
          </form>
        </AdminDialog>
      )}
    </div>
  );
};

export default ProductsPage;
