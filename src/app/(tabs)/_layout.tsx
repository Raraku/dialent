import { Tabs } from 'expo-router';
import { Icon, Masthead } from '@/ui/editorial';
import { fonts, useTheme } from '@/ui/theme';

export default function TabLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        header: ({ options, route }) => (
          <Masthead
            title={route.name === 'index' ? 'Persistent Agents' : (options.title ?? '')}
            home
            settings={route.name !== 'settings'}
          />
        ),
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.secondary,
        tabBarStyle: {
          backgroundColor: colors.canvas,
          borderTopColor: colors.border,
          minHeight: 62,
          paddingTop: 6,
        },
        tabBarItemStyle: { minHeight: 48 },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.4 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Agents',
          tabBarAccessibilityLabel: 'Agents',
          tabBarIcon: ({ focused }) => (
            <Icon
              name="head-cog-outline"
              color={focused ? colors.accent : colors.secondary}
              size={24}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarAccessibilityLabel: 'History',
          tabBarIcon: ({ focused }) => (
            <Icon
              name="text-box-edit-outline"
              color={focused ? colors.accent : colors.secondary}
              size={23}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarAccessibilityLabel: 'Settings',
          tabBarIcon: ({ focused }) => (
            <Icon name="tune" color={focused ? colors.accent : colors.secondary} size={24} />
          ),
        }}
      />
    </Tabs>
  );
}
