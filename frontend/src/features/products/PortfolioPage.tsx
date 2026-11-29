import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Boxes, Search, Layers } from 'lucide-react';
import { Card } from '@/widgets/Card';
import { SearchField } from '@/widgets/Field';
import { SectionTitle } from '@/widgets/Card';
import { EmptyState } from '@/widgets/State';
import { PRODUCTS } from '@/constants';
import { productIcon, productAccent } from './productMeta';
import { useWizard } from '@/features/quotation/WizardContext';
import type { Product, ProductCode } from '@/models';

export function PortfolioPage() {
  const navigate = useNavigate();
  const wizard = useWizard();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRODUCTS;
    return PRODUCTS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [query]);

  function select(product: Product) {
    wizard.reset();
    wizard.set({ product: product.code });
    navigate(`/portfolio/${product.code}`);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Equipment Portfolio"
          subtitle="Select a product to begin configuration"
          icon={<Boxes className="h-5 w-5" />}
          action={
            <div className="hidden sm:block w-64">
              <SearchField value={query} onChange={setQuery} placeholder="Search equipment…" />
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search equipment…" />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Search className="h-8 w-8" />}
            title="No equipment found"
            description={`No products match "${query}". Try a different search term.`}
            action={{ label: 'Clear search', onClick: () => setQuery('') }}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((product) => {
            const Icon = productIcon[product.code];
            const accent = productAccent[product.code];
            return (
              <button
                key={product.code}
                onClick={() => select(product)}
                className="group text-left animate-fade-in"
              >
                <Card hover className="h-full overflow-hidden">
                  <div className={`relative h-32 bg-gradient-to-br ${accent} p-5 flex items-end`}>
                    <div className="absolute top-4 right-4 grid place-items-center h-9 w-9 rounded-xl bg-white/15 backdrop-blur ring-1 ring-white/20">
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <p className="text-white/70 text-xs font-semibold uppercase tracking-wider">
                        {product.code}
                      </p>
                      <p className="text-white text-lg font-bold leading-tight mt-0.5">
                        {product.fullName}
                      </p>
                    </div>
                  </div>
                  <div className="p-5">
                    <p className="text-sm text-ink-600 leading-relaxed line-clamp-2 min-h-[40px]">
                      {product.description}
                    </p>
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-ink-100">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500">
                        <Layers className="h-3.5 w-3.5" />
                        {product.hasDesignType ? 'Design type required' : 'Standard config'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-navy-700 group-hover:text-teal-600 transition-colors">
                        Configure
                        <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type { ProductCode };
