import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { themedStyles, colors, fonts, shadow } from '../../src/theme';

export default function TabsLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = 72 + insets.bottom;
  const fabBottom = tabBarHeight + 10;

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: [styles.bar, { height: tabBarHeight, paddingBottom: insets.bottom }],
          tabBarActiveTintColor: colors.teal,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: styles.label,
        }}
      >
        <Tabs.Screen name="feed" options={{ title: 'Feed', tabBarIcon: ({ focused }) => <Text style={[styles.icon, focused && styles.iconActive]}>▦</Text> }} />
        <Tabs.Screen name="map" options={{ title: 'Map', tabBarIcon: ({ focused }) => <Text style={[styles.icon, focused && styles.iconActive]}>◎</Text> }} />
        <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: ({ focused }) => <Text style={[styles.icon, focused && styles.iconActive]}>✧</Text> }} />
        <Tabs.Screen name="ai" options={{ title: 'AI', tabBarIcon: ({ focused }) => <Text style={[styles.icon, focused && styles.iconActive]}>✦</Text> }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ focused }) => <Text style={[styles.icon, focused && styles.iconActive]}>◉</Text> }} />
        <Tabs.Screen name="create" options={{ href: null }} />
      </Tabs>
      <View pointerEvents="box-none" style={[styles.fabLayer, { bottom: fabBottom }]}>
        <Pressable
          onPress={() => router.push('/create-post')}
          accessibilityRole="button"
          accessibilityLabel="Create post"
          style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <Text style={styles.fabText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themedStyles((colors) => StyleSheet.create({
  root: { flex: 1 },
  bar: { backgroundColor: colors.white, borderTopColor: colors.line, paddingTop: 6, paddingHorizontal: 0 },
  label: { fontFamily: fonts.w800, fontSize: 11 },
  icon: { fontSize: 20, color: colors.muted },
  iconActive: { color: colors.teal },
  fabLayer: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  fab: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.cream, ...shadow.coral },
  fabText: { color: colors.coralInk, fontSize: 30, fontFamily: fonts.w900, marginTop: -4 },
}))
