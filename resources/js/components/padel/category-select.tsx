import { NativeSelect } from '@/components/padel/field';
import type { CategoryGroup, SharedData } from '@/types';
import { usePage } from '@inertiajs/react';

/** Escalas del club activo (prop compartida); sin club, 1ª … 6ª. */
export function useCategoryGroups(): CategoryGroup[] {
    const { club } = usePage<SharedData>().props;
    return club?.category_groups?.length
        ? club.category_groups
        : [{ name: 'Categorías', gender: 'any', levels: ['1ª', '2ª', '3ª', '4ª', '5ª', '6ª'] }];
}

/**
 * Selector de categoría agrupado por escala («Varones: 1ª…6ª», «Damas: Damas A…D»).
 * Es un <select> nativo: en el celular abre la lista del teléfono. Si el valor actual no está en las escalas, se muestra igual.
 */
export function CategorySelect({
    value,
    onChange,
    groups,
    emptyLabel = 'No sé',
    gender,
    ...props
}: {
    value: string;
    onChange: (v: string) => void;
    groups?: CategoryGroup[];
    emptyLabel?: string;
    /** Muestra solo las escalas de esta rama (más las generales). */
    gender?: 'male' | 'female' | null;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'>) {
    const fallback = useCategoryGroups();
    const all = groups?.length ? groups : fallback;
    const shown = gender ? all.filter((g) => g.gender === 'any' || g.gender === gender) : all;
    const list = shown.length ? shown : all;
    const known = list.some((g) => g.levels.includes(value));

    return (
        <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} {...props}>
            <option value="">{emptyLabel}</option>
            {value && !known && <option value={value}>{value}</option>}
            {list.length === 1
                ? list[0].levels.map((l) => (
                      <option key={l} value={l}>
                          {l}
                      </option>
                  ))
                : list.map((g) => (
                      <optgroup key={g.name} label={g.name}>
                          {g.levels.map((l) => (
                              <option key={l} value={l}>
                                  {l}
                              </option>
                          ))}
                      </optgroup>
                  ))}
        </NativeSelect>
    );
}
