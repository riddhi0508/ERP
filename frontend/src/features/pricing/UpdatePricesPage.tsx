import type { ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cog, CircleDot, FlaskConical, Disc, Layers } from 'lucide-react';
import { MotorsPage } from './MotorsPage';
import { GearboxesPage } from './GearboxesPage';
import { StoolsPage } from './StoolsPage';
import { SealsPage } from './SealsPage';
import { MaterialsPage } from './MaterialsPage';

// One page for every price list. The cards at the top pick which list is shown
// below (kept in ?tab= so a refresh or a shared link lands on the same list).

const CATEGORIES: {
  id: string;
  title: string;
  description: string;
  icon: typeof Cog;
  Panel: ComponentType;
}[] = [
  { id: 'motors', title: 'Motor Prices', description: 'Main & hydraulic motors', icon: Cog, Panel: MotorsPage },
  { id: 'gearboxes', title: 'Gearbox Prices', description: 'Gearbox models', icon: CircleDot, Panel: GearboxesPage },
  { id: 'stools', title: 'Stool Prices', description: 'By capacity', icon: FlaskConical, Panel: StoolsPage },
  { id: 'seals', title: 'Mechanical Seal Prices', description: 'Double mechanical seal, by capacity', icon: Disc, Panel: SealsPage },
  { id: 'materials', title: 'MOC Prices', description: 'SS 316 / SS 304 / IS 2062 rates per kg', icon: Layers, Panel: MaterialsPage },
];

export function UpdatePricesPage() {
  const [params, setParams] = useSearchParams();
  const active = CATEGORIES.find((c) => c.id === params.get('tab')) ?? CATEGORIES[0];
  const { Panel } = active;

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {CATEGORIES.map((c) => {
          const Icon = c.icon;
          const selected = c.id === active.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setParams({ tab: c.id }, { replace: true })}
              aria-pressed={selected}
              className={[
                'card-base p-4 text-left transition-all hover:shadow-card-hover',
                selected ? 'ring-2 ring-steel-500' : '',
              ].join(' ')}
            >
              <div
                className={[
                  'grid place-items-center h-9 w-9 rounded-xl mb-3',
                  selected ? 'bg-navy-700 text-white' : 'bg-navy-50 text-navy-700',
                ].join(' ')}
              >
                <Icon className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-ink-900">{c.title}</p>
              <p className="text-xs text-ink-500 mt-0.5">{c.description}</p>
            </button>
          );
        })}
      </div>

      <Panel key={active.id} />
    </div>
  );
}
