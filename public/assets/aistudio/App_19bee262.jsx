import { useState, useEffect } from "react";
import { supabase } from "./lib/supabaseClient";
import ProductForm from "./components/ProductForm";
import ProductCard from "./components/ProductCard";
import ShoppingList from "./components/ShoppingList";
import { Package, ShoppingCart, Search } from "lucide-react";
import "./App.css";

export default function App() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [activeTab, setActiveTab] = useState("inventario");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Todas");

  // 1. Cargar productos desde Supabase al abrir la app
  const fetchProducts = async () => {
    setLoading(true);
    setErrorMsg("");
    const { data, error } = await supabase
      .from("productos")
      .select("*")
      .order("id", { ascending: false });

    if (error) {
      console.error("Error al cargar:", error);
      setErrorMsg("No se pudieron cargar los productos: " + error.message);
    } else {
      setProducts(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  // 2. Insertar nuevo producto en Supabase
  const addProduct = async (newProduct) => {
    const { data, error } = await supabase
      .from("productos")
      .insert([newProduct])
      .select();

    if (error) {
      alert("Error al guardar: " + error.message);
      return;
    }

    if (data && data.length > 0) {
      setProducts([data[0], ...products]);
    }
  };

  // 3. Sumar o restar cantidad en Supabase
  const updateQuantity = async (id, delta) => {
    const current = products.find((p) => p.id === id);
    if (!current) return;

    const newQty = Math.max(0, current.cantidad + delta);

    // Actualización rápida en pantalla
    setProducts(
      products.map((p) => (p.id === id ? { ...p, cantidad: newQty } : p))
    );

    const { error } = await supabase
      .from("productos")
      .update({ cantidad: newQty, actualizado_en: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      alert("Error al actualizar cantidad: " + error.message);
      fetchProducts(); // Revertir si falló en la nube
    }
  };

  // 4. Eliminar producto de Supabase
  const deleteProduct = async (id) => {
    if (!confirm("¿Seguro que quieres eliminar este producto?")) return;

    const { error } = await supabase.from("productos").delete().eq("id", id);

    if (error) {
      alert("Error al eliminar: " + error.message);
      return;
    }

    setProducts(products.filter((p) => p.id !== id));
  };

  const lowStockCount = products.filter((p) => p.cantidad <= p.minimo).length;

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.nombre.toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      categoryFilter === "Todas" || p.categoria === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>Inventario de Casa</h1>
        <div className="tabs">
          <button
            className={`tab ${activeTab === "inventario" ? "active" : ""}`}
            onClick={() => setActiveTab("inventario")}
          >
            <Package size={18} /> Despensa ({products.length})
          </button>
          <button
            className={`tab ${activeTab === "compras" ? "active" : ""}`}
            onClick={() => setActiveTab("compras")}
          >
            <ShoppingCart size={18} /> Lista Súper
            {lowStockCount > 0 && (
              <span className="badge-count">{lowStockCount}</span>
            )}
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            background: "#fee2e2",
            color: "#b91c1c",
            padding: "12px",
            borderRadius: "8px",
            marginBottom: "16px"
          }}
        >
          {errorMsg}
        </div>
      )}

      {activeTab === "inventario" ? (
        <main>
          <ProductForm onAdd={addProduct} />

          <div className="filters-bar">
            <div className="search-box">
              <Search size={18} />
              <input
                type="text"
                placeholder="Buscar producto..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="Todas">Todas las categorías</option>
              <option value="Despensa">Despensa</option>
              <option value="Refrigerador">Refrigerador</option>
              <option value="Congelador">Congelador</option>
              <option value="Limpieza">Limpieza</option>
              <option value="Otros">Otros</option>
            </select>
          </div>

          {loading ? (
            <p className="no-results">Cargando inventario desde la nube...</p>
          ) : (
            <div className="product-list">
              {filteredProducts.length > 0 ? (
                filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onUpdateQty={updateQuantity}
                    onDelete={deleteProduct}
                  />
                ))
              ) : (
                <p className="no-results">No hay productos registrados aún.</p>
              )}
            </div>
          )}
        </main>
      ) : (
        <main>
          <ShoppingList products={products} onRestock={updateQuantity} />
        </main>
      )}
    </div>
  );
}