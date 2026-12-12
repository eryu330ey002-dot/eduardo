import { Plus, Minus, Trash2, AlertTriangle } from "lucide-react";

export default function ProductCard({ product, onUpdateQty, onDelete }) {
  const isLowStock = product.cantidad <= product.minimo;

  return (
    <div className={`product-card ${isLowStock ? "low-stock" : ""}`}>
      <div className="product-info">
        <div className="product-header">
          <h4>{product.nombre}</h4>
          <span className="badge">{product.categoria}</span>
        </div>
        <p className="meta">
          Mínimo: {product.minimo}
          {product.vencimiento ? ` · Vence: ${product.vencimiento}` : ""}
        </p>
        {isLowStock && (
          <p className="alert-text">
            <AlertTriangle size={15} /> Stock bajo o agotado
          </p>
        )}
      </div>

      <div className="product-actions">
        <button
          type="button"
          className="btn-qty"
          onClick={() => onUpdateQty(product.id, -1)}
          aria-label="Restar unidad"
        >
          <Minus size={16} />
        </button>
        <span className="qty-value">{product.cantidad}</span>
        <button
          type="button"
          className="btn-qty"
          onClick={() => onUpdateQty(product.id, 1)}
          aria-label="Sumar unidad"
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="btn-delete"
          onClick={() => onDelete(product.id)}
          aria-label="Eliminar producto"
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}