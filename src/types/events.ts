/**
 * Event Catalog & Ticket Types (Projected from Event Service)
 */

export type EventCategory =
  | 'MUSIC'
  | 'TECH'
  | 'FOOD'
  | 'ART'
  | 'BUSINESS'
  | 'SPORTS'
  | 'EDUCATION'
  | 'ENTERTAINMENT'
  | 'OTHER';

export type EventStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'ON_SALE'
  | 'SOLD_OUT'
  | 'COMPLETED'
  | 'CANCELLED';

export interface TicketTypeProjection {
  id: string;
  name: string;
  price: number;
  totalQuantity: number;
  soldQuantity: number;
  maxPerOrder: number;
  maxPerAttendee?: number; // Target Workstream B §5.8
  isActive: boolean;
  saleStartDate?: string;
  saleEndDate?: string;
}

export interface EventScheduleItem {
  id: string;
  startTime: string;
  endTime: string;
  title: string;
  speaker?: string;
  location?: string;
}

export interface EventDetailDTO {
  id: string;
  title: string;
  slug?: string;
  description: string;
  category: EventCategory;
  venue: string;
  address: string;
  city: string;
  timezone?: string;
  latitude?: number;
  longitude?: number;
  startDate: string;
  endDate: string;
  registrationDeadline?: string;
  thumbnailUrl?: string;
  bannerUrl?: string;
  status: EventStatus;
  isSalesActive: boolean;
  ticketTypes: TicketTypeProjection[];
  schedules?: EventScheduleItem[];
  organizerId?: string;
  organizerName?: string;
}

export interface EventSummaryDTO {
  id: string;
  title: string;
  slug?: string;
  shortDesc?: string;
  category: EventCategory;
  venue: string;
  city: string;
  startDate: string;
  endDate?: string;
  thumbnailUrl?: string;
  bannerUrl?: string;
  status: EventStatus;
  isSalesActive: boolean;
  isFeatured?: boolean;
  minPrice?: number;
  currentAttendees?: number;
  maxAttendees?: number;
}

export interface EventPageDTO {
  content: EventSummaryDTO[];
  number: number;
  size: number;
  totalPages: number;
  totalElements: number;
}

export interface EventListItemDTO {
  id: string;
  title: string;
  slug?: string;
  category: EventCategory;
  venue: string;
  city: string;
  startDate: string;
  endDate: string;
  thumbnailUrl?: string;
  bannerUrl?: string;
  minPrice: number;
  status: EventStatus;
  isSalesActive: boolean;
}

