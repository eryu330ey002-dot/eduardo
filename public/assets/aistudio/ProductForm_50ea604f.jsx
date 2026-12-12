import { useState } from "react";
import { PlusCircle } from "lucide-react";

export default function ProductForm({ onAdd }) {
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState("Despensa");
  const [cantidad, setCantidad] = useState(1);
  const [minimo, setMinimo] = useState(1);
  const [vencimiento, setVencimiento] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nombre.trim() || saving) return;

    setSaving(true);
    await onAdd({
      nombre: nombre.trim(),
      categoria,
      cantidad: Number(cantidad),
      minimo: Number(minimo),
      vencimiento: vencimiento || null
    });
    setSaving(false);

    setNombre("");
    setCantidad(1);
    setMinimo(1);
    setVencimiento("");
  };

  return (
    <form onSubmit={handleSubmit} className="form-card">
      <h3>Agregar Producto</h3>
      <div className="form-grid">
        <input
          type="text"
          placeholder="Ej: Fideos Espagueti 400g"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          required
        />

        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="Despensa">Despensa</option>
          <option value="Refrigerador">Refrigerador</option>
          <option value="Congelador">Congelador</option>
          <option value="Limpieza">Limpieza</option>
          <option value="Otros">Otros</option>
        </select>

        <div className="input-group">
          <label>Cantidad actual:</label>
          <input
            type="number"
            min="0"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
          />
        </div>

        <div className="input-group">
          <label>Stock mínimo:</label>
          <input
            type="number"
            min="0"
            value={minimo}
            onChange={(e) => setMinimo(e.target.value)}
          />
        </div>

        <div className="input-group">
          <label>Vencimiento (opcional):</label>
          <input
            type="date"
            value={vencimiento}
            onChange={(e) => setVencimiento(e.target.value)}
          />
        </div>
      </div>

      <button type="submit" className="btn-primary" disabled={saving}>
        <PlusCircle size={18} /> {saving ? "Guardando..." : "Guardar en Inventario"}
      </button>
    </form>
  );
}