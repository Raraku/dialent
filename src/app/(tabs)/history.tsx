import { Redirect } from 'expo-router';
// History belongs to each agent in the redesign. Keep old links recoverable.
export default function HistoryScreen() {
  return <Redirect href="/" />;
}
