// Settings + about: language, light / dark, transfers default, time to the station (location), timetable info, disclaimer, data licence.
import Constants from 'expo-constants';
import type { ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ColorHeader } from '../components/ColorHeader';
import { BottomSpace } from '../components/ScreenEdges';
import { Icon, SectionTitle, shadow, T, type IconName } from '../components/ui';
import { provider } from '../data/provider';
import { hapticTap } from '../lib/haptics';
import { useI18n, type Lang } from '../lib/i18n';
import { useLocation } from '../lib/location';
import { useSettings, type Appearance } from '../lib/settings';
import { font, radius, useTheme } from '../lib/theme';

// The "Source code" link at the bottom; leave it empty to hide the link.
const GITHUB_URL: string = 'https://github.com/TjasPugelj/WindRunner';

const LOOKS: Appearance[] = ['auto', 'light', 'dark'];
const LANGS: [Lang, string][] = [['en', 'English'], ['sl', 'Slovenščina']];

export default function SettingsScreen() {
  const c = useTheme();
  const { t, lang, setLang } = useI18n();
  const { appearance, setAppearance, transfers, setTransfers, stationTime, setStationTime } = useSettings();
  const { allowed, askAgain } = useLocation();
  const info = provider.info();
  const [y, m, d] = info.generated.slice(0, 10).split('-').map(Number);

  return (
    <View style={{ flex: 1 }}>
      <ColorHeader title={t.settings} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <SectionTitle>{t.language}</SectionTitle>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          {LANGS.map(([l, label]) => <Choice key={l} label={label} on={lang === l} onPress={() => setLang(l)} />)}
        </View>

        <SectionTitle>{t.appearance}</SectionTitle>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          {LOOKS.map((a) => (
            <Choice
              key={a}
              label={{ auto: t.appearanceAuto, light: t.appearanceLight, dark: t.appearanceDark }[a]}
              on={appearance === a}
              onPress={() => setAppearance(a)}
            />
          ))}
        </View>

        <SectionTitle>{t.searching}</SectionTitle>
        <View style={[styles.group, shadow, { backgroundColor: c.card, marginBottom: 10 }]}>
          <Row
            icon="transit-transfer" color={c.primary} title={t.transfersSetting} text={t.transfersHint}
            right={
              <Switch
                value={transfers}
                onValueChange={(on) => { hapticTap(); setTransfers(on); }}
                trackColor={{ false: c.lineHi, true: c.primary }}
                thumbColor="#FFFFFF"
                accessibilityLabel={t.transfersSetting}
              />
            }
          />
          <Row
            icon="map-marker" color="#12B886" title={t.stationTime} text={t.stationTimeHint} last
            right={
              <Switch
                value={stationTime && allowed}
                onValueChange={(on) => { hapticTap(); setStationTime(on); if (on && !allowed) askAgain(); }}
                trackColor={{ false: c.lineHi, true: c.primary }}
                thumbColor="#FFFFFF"
                accessibilityLabel={t.stationTime}
              />
            }
          />
        </View>

        <SectionTitle>{t.myRoutes}</SectionTitle>
        <View style={[styles.group, shadow, { backgroundColor: c.card, marginBottom: 10 }]}>
          <Row icon="gesture-tap-hold" color={c.board} title={t.cardHint} last />
        </View>

        <SectionTitle>{t.timetable}</SectionTitle>
        <View style={[styles.group, shadow, { backgroundColor: c.card }]}>
          <Row icon="calendar-check" color={c.train} title={`${t.updated} ${d}. ${m}. ${y}`} text={`${t.timetableVersion}: ${info.feedVersion}`} />
          <Row icon="cellphone-check" color="#12B886" title={t.offline} />
          <Row icon="database-outline" color={c.board} title={t.dataCredit} last />
        </View>

        <View style={{ marginTop: 10 }}><SectionTitle>{t.about}</SectionTitle></View>
        <View style={[styles.group, shadow, { backgroundColor: c.card }]}>
          <Row icon="information-outline" color={c.primary} title={t.disclaimer} text={t.notAffiliated} last={!GITHUB_URL} />
          {!!GITHUB_URL && (
            <Pressable onPress={() => Linking.openURL(GITHUB_URL)} accessibilityRole="link">
              <Row icon="github" color="#24292F" title={t.sourceCode} last />
            </Pressable>
          )}
        </View>

        <Text style={{ color: c.muted, fontFamily: font.ui, fontSize: 13, textAlign: 'center', marginTop: 14 }}>
          WindRunner {Constants.expoConfig?.version}
        </Text>
        <BottomSpace />
      </ScrollView>
    </View>
  );
}

/** One of a few big buttons next to each other; the chosen one is blue. */
function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={() => { hapticTap(); onPress(); }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[styles.choice, shadow, { backgroundColor: on ? c.primary : c.card }]}
    >
      <T bold numberOfLines={1} style={{ color: on ? c.onPrimary : c.text }}>{label}</T>
    </Pressable>
  );
}

/** Icon in a coloured square + title + optional second line. */
function Row({ icon, color, title, text, last, right }: {
  icon: IconName; color: string; title: string; text?: string; last?: boolean; right?: ReactNode;
}) {
  const c = useTheme();
  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderColor: c.line }]}>
      <View style={[styles.rowIcon, { backgroundColor: color }]}><Icon name={icon} size={20} color="#FFFFFF" /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontSize: 15, lineHeight: 21 }}>{title}</T>
        {text && <T style={{ fontSize: 13, lineHeight: 18, color: c.muted }}>{text}</T>}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { flex: 1, height: 50, borderRadius: radius, alignItems: 'center', justifyContent: 'center' },
  group: { borderRadius: radius, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
