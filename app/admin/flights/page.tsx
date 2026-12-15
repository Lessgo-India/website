import type { Metadata } from 'next';
import AdminFlights from '@ui/admin/flights/AdminFlights';

export const metadata: Metadata = {
  title: 'Flights',
};

export default function AdminFlightsPage() {
  return <AdminFlights />;
}
