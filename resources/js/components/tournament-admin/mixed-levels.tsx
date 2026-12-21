import { useCategoryGroups } from '@/components/padel/category-select';
import { cn } from '@/lib/utils';
import type { CategoryGroup, MixedLevels } from '@/types';

export const NO_MIXED_LEVELS: MixedLevels = { men: [], women: [] };

/** Lo marcado en un mixto; si venía con un solo «Nivel» (forma antigua), ese nivel queda marcado en su lado. */
export function initialMixedLevels(c: { mixed_levels?: MixedLevels | null; level: string | null } | undefined, groups: CategoryGroup[]): MixedLevels {
    if (c?.mixed_levels) return c.mixed_levels;
    const level = c?.level;
    const has = (gender: string) => !!level && groups.some((g) => (g.gender === gender || g.gender === 'any') && g.levels.includes(level));
    return { men: level && has('male') ? [level] : [], women: level && has('female') ? [level] : [] };
}

/** «Hombres: 4ª, 5ª · Mujeres: Damas B»; vacío si no hay límites. */
export function describeMixedLevels(m?: MixedLevels | null): string {
    if (!m || (!m.men.length && !m.women.length)) return '';
    return `Hombres: ${m.men.join(', ') || 'todas'} · Mujeres: ${m.women.join(', ') || 'todas'}`;
}

/** Mixtos: qué categorías de hombres y de mujeres pueden jugar. Sin marcar ninguna, pueden todas. */
export function MixedLevelsField({
    value,
    onChange,
    error,
    className,
}: {
    value: MixedLevels;
    onChange: (v: MixedLevels) => void;
    error?: string;
    className?: string;
}) {
    const groups = useCategoryGroups();
    const row = (key: keyof MixedLevels, gender: 'male' | 'female', label: string) => {
        const levels = groups.filter((g) => g.gender === gender || g.gender === 'any').flatMap((g) => g.levels);
        return (
            <div>
                <div className="mb-1.5 text-[13px] font-medium">
                    {label} <span className="text-muted-foreground font-normal">{value[key].length === 0 && '· pueden todas'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {levels.map((l) => {
                        const on = value[key].includes(l);
                        return (
                            <button
                                key={l}
                                type="button"
                                aria-pressed={on}
                                onClick={() => onChange({ ...value, [key]: levels.filter((x) => (x === l ? !on : value[key].includes(x))) })}
                                className={cn(
                                    'rounded-full border px-3 py-1 text-sm font-semibold transition',
                                    on ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground hover:border-primary/50',
                                )}
                            >
                                {l}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div className={cn('grid gap-3 rounded-xl border p-3', className)}>
            <div>
                <div className="text-sm font-semibold">Quiénes pueden jugar este mixto</div>
                <p className="text-muted-foreground text-xs">
                    Marca las categorías permitidas. Con alguna marcada, la pareja debe ser un hombre y una mujer.
                </p>
            </div>
            {row('men', 'male', 'Hombres')}
            {row('women', 'female', 'Mujeres')}
            {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
    );
}
