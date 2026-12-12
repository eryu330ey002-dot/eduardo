import { useEffect, useState } from 'react';
import { ProductCategory } from '../types/product';
import { CATEGORY_STYLES } from '../utils/categoryStyles';

interface ProductThumbnailProps {
  fotoUrl?: string | null;
  nombre: string;
  categoria: ProductCategory;
  size?: 'md' | 'lg';
  onPreview?: () => void;
}

export default function ProductThumbnail({
  fotoUrl,
  nombre,
  categoria,
  size = 'md',
  onPreview,
}: ProductThumbnailProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [fotoUrl]);

  const style = CATEGORY_STYLES[categoria] ?? CATEGORY_STYLES.Otros;
  const Icon = style.icon;
  const dimClass = size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';

  if (fotoUrl && !imgError) {
    if (onPreview) {
      return (
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Ver foto de ${nombre}`}
          className={`${dimClass} shrink-0 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 active:scale-95 transition-transform`}
        >
          <img
            src={fotoUrl}
            alt={nombre}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        </button>
      );
    }

    return (
      <div
        className={`${dimClass} shrink-0 rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}
      >
        <img
          src={fotoUrl}
          alt={nombre}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex ${dimClass} shrink-0 items-center justify-center rounded-xl ${style.tileBg} ${style.tileText}`}
      aria-hidden="true"
    >
      <Icon className={size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'} />
    </div>
  );
}
