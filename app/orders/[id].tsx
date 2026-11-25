import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import OrderDetailScreen from '../../src/features/orders/OrderDetailScreen';

export default function OrderDetailRoute() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const orderId = Array.isArray(id) ? (id[0] ?? '') : (id ?? '');

  return <OrderDetailScreen orderId={orderId} />;
}
