import { PlusCircle } from "lucide-react";

export default function ShoppingList({ products, onRestock }) {
  const neededProducts = products.filter((p) => p.cantidad <= p.minimo);

  if (neededProducts.length === 0) {
    return (
      <div className="empty-shopping">
        <p>Todo está por encima de tu stock mínimo. No necesitas comprar nada hoy.</p>
      </div>
    );
  }

  return (
    <div className="shopping-list">
      <h3>Productos por comprar</h3>
      {neededProducts.map((item) => {
        const suggested = Math.max(1, item.minimo - item.cantidad + 1);
        return (
          <div key={item.id} className="shopping-item">
            <div>
              <strong>{item.nombre}</strong>
              <p className="meta">
                Actual: {item.cantidad} · Mínimo: {item.minimo}
              </p>
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onRestock(item.id, suggested)}
            >
              <PlusCircle size={16} /> Comprar +{suggested}
            </button>
          </div>
        );
      })}
    </div>
  );
}