import { StyleSheet, Text, View } from 'react-native';

export default function IndexScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Prestige Planner Mobile</Text>
      <Text style={styles.status}>Phase 12 Mobile Skeleton</Text>
      <Text style={styles.body}>React Native + Expo + TypeScript</Text>
      <Text style={styles.body}>Technical placeholder only; no business feature is implemented.</Text>
      <Text style={styles.body}>The Gateway is the only future backend entry point.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  status: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  body: {
    maxWidth: 480,
    textAlign: 'center',
  },
});
