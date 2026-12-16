import React, { useState } from 'react';
import { Beef } from 'lucide-react';
import { CATEGORY_LABELS, ProductCategory } from '../types/butcher';

interface ProductImageProps {
  src?: string;
  alt: string;
  category: ProductCategory;
  className?: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  category,
  className = 'h-full w-full object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-red-50 via-stone-100 to-red-100/70 p-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-900/10 text-red-800">
          <Beef className="h-6 w-6" />
        </div>
        <span className="mt-2 text-xs font-semibold text-red-950/70">
          {CATEGORY_LABELS[category]}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
