import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useTheme } from '@/ui/theme';

export default function TabLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.canvas },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.secondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarItemStyle: { minHeight: 48 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Agents',
          tabBarAccessibilityLabel: 'Agents',
          headerTitle: 'Repartee',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              accessible={false}
              aria-hidden={true}
              name="chatbubbles-outline"
              color={focused ? colors.accent : colors.secondary}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarAccessibilityLabel: 'History',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              accessible={false}
              aria-hidden={true}
              name="time-outline"
              color={focused ? colors.accent : colors.secondary}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarAccessibilityLabel: 'Settings',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              accessible={false}
              aria-hidden={true}
              name="options-outline"
              color={focused ? colors.accent : colors.secondary}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
