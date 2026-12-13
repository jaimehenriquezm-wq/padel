import AppearanceTabs from '@/components/appearance-tabs';
import SettingsLayout, { SettingsCard } from '@/layouts/settings/layout';

export default function Appearance() {
    return (
        <SettingsLayout title="Apariencia">
            <SettingsCard title="Apariencia" description="Elige cómo se ve Padelea en este dispositivo.">
                <AppearanceTabs />
            </SettingsCard>
        </SettingsLayout>
    );
}
