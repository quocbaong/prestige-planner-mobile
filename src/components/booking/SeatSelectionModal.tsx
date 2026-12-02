/**
 * Authoritative Seat Selection Modal for Prestige Planner Mobile
 * 100% Exact Port of Web FE Amphitheater Seating Architecture:
 * - Fan-shaped amphitheater seating bowl radiating in concentric rings from stage center
 * - Curved trapezoid stage (SÂN KHẤU) with spotlight icons and authentic geometry
 * - Exact Web color palette (#9b72f2 VIP, #69b4f8 Premium, #63d89b Standard, #fbbf24 Economy, #f472b6 VVIP)
 * - Exact Web selection color (#f97316 Vibrant Orange) & sold color (#d5d9e0 Gray)
 * - Large touch hit-targets for smooth mobile interaction
 * - Floating Zoom Controls (+ / - / Reset) with interactive pan/zoom viewport
 * - Event Summary Card (bg-[#F6F6FB]) with banner, date, time, venue, city & category pill
 * - "Thông tin vé" with tier cards, remaining inventory & "Đang chọn" / "Đang xem khu vực" badges
 * - "Vé đã chọn" with ShoppingCart icon, sector labels, seat IDs, and quick removal
 * - Bottom payment bar with bold total in indigo + "Tiến hành thanh toán" button
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Modal,
  StatusBar,
  ScrollView,
  Dimensions,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  X,
  Ticket,
  Calendar,
  Clock,
  MapPin,
  Music,
  Armchair,
  Plus,
  Minus,
  Info,
  ShoppingCart,
  RotateCcw,
} from 'lucide-react-native';
import Svg, { G, Path, Circle, Rect, Polygon, Text as SvgText } from 'react-native-svg';
import { EventDetailDTO, TicketTypeProjection } from '../../types/events';
import {
  formatPrice,
  formatDateWithTimezone,
  formatTimeWithTimezone,
  resolveEventImageUrl,
} from '../../utils/eventHelpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Color for currently selected seats (Vibrant Orange matching Web)
const SELECTED_SEAT_COLOR = '#f97316';

// Tier color definitions matching Web FE reference
const TIER_COLORS = [
  { dotHex: '#9b72f2', hoverHex: '#7c3aed', lightBg: '#F5F3FF', borderHex: '#DDD6FE', textHex: '#6D28D9' },
  { dotHex: '#69b4f8', hoverHex: '#3b82f6', lightBg: '#EFF6FF', borderHex: '#BFDBFE', textHex: '#1D4ED8' },
  { dotHex: '#63d89b', hoverHex: '#10b981', lightBg: '#ECFDF5', borderHex: '#A7F3D0', textHex: '#047857' },
  { dotHex: '#fbbf24', hoverHex: '#d97706', lightBg: '#FFFBEB', borderHex: '#FDE68A', textHex: '#B45309' },
  { dotHex: '#f472b6', hoverHex: '#db2777', lightBg: '#FDF2F8', borderHex: '#FBCFE8', textHex: '#BE185D' },
];

const MAX_VISUAL_SEATS_CAP = 600;

export interface SelectedSeat {
  id: string; // e.g. "A1-1", "B2-5"
  sectorCode?: string;
  row?: string;
  number?: number;
  tierId: string;
  tierName: string;
  price: number;
}

export interface SeatSelectionModalProps {
  visible: boolean;
  onClose: () => void;
  event: EventDetailDTO | null;
  currentSelectedSeats?: SelectedSeat[];
  onConfirmSeats: (seats: SelectedSeat[], primaryTier?: TicketTypeProjection) => void;
  maxSeatsAllowed?: number;
}

interface TierAvailability {
  total: number;
  sold: number;
  remaining: number;
  maxPerOrderCap: number;
  orderLimit: number;
  isBookable: boolean;
  statusReason: string;
}

interface TierMeta {
  tier: TicketTypeProjection;
  colorMeta: typeof TIER_COLORS[0];
  availability: TierAvailability;
}

interface AmphitheaterSeat {
  id: string;
  sectorCode: string;
  x: number;
  y: number;
  tier: TicketTypeProjection;
  colorMeta: typeof TIER_COLORS[0];
  availability: TierAvailability;
  isBooked: boolean;
  isBookable: boolean;
}

interface AmphitheaterLayout {
  seats: AmphitheaterSeat[];
  viewBox: string;
  seatRadius: number;
  stagePath: string;
  stageIconTransform: { x: number; y: number; scale: number };
  stageTextX: number;
  stageTextY: number;
  stageFontSize: number;
  vbWidth: number;
  vbHeight: number;
}

// Helper: allocate by weights matching Web
const allocateByWeights = (total: number, weights: number[]): number[] => {
  if (total <= 0 || weights.length === 0) return weights.map(() => 0);
  const weightSum = weights.reduce((acc, w) => acc + w, 0) || 1;
  const counts = weights.map((w) => Math.floor((total * w) / weightSum));
  let remainder = total - counts.reduce((acc, c) => acc + c, 0);

  let idx = counts.length - 1;
  while (remainder > 0) {
    counts[idx % counts.length] += 1;
    remainder -= 1;
    idx = idx > 0 ? idx - 1 : counts.length - 1;
  }
  return counts;
};

// Helper: distribute symmetrically across wedges matching Web
const distributeAcrossWedgesSymmetrically = (rowTotal: number, numWedges: number): number[] => {
  const base = Math.floor(rowTotal / numWedges);
  const rem = rowTotal % numWedges;
  const result = new Array(numWedges).fill(base);

  if (numWedges === 3) {
    if (rem === 1) result[1] += 1;
    else if (rem === 2) {
      result[0] += 1;
      result[2] += 1;
    }
    return result;
  }

  // numWedges === 5
  if (rem === 1) {
    result[2] += 1;
  } else if (rem === 2) {
    result[1] += 1;
    result[3] += 1;
  } else if (rem === 3) {
    result[1] += 1;
    result[2] += 1;
    result[3] += 1;
  } else if (rem === 4) {
    result[0] += 1;
    result[1] += 1;
    result[3] += 1;
    result[4] += 1;
  }
  return result;
};

// Helper: compute tier availability matching Web
const getTierAvailability = (ticket: TicketTypeProjection, event: EventDetailDTO | null, now = Date.now()): TierAvailability => {
  const total = Math.max(0, Number(ticket?.totalQuantity) || 0);
  const sold = Math.min(total, Math.max(0, Number(ticket?.soldQuantity) || 0));
  const remaining = Math.max(0, total - sold);
  const maxPerOrderCap = Math.max(0, Number(ticket?.maxPerOrder ?? 8));
  const orderLimit = Math.min(remaining, maxPerOrderCap);

  let statusReason = '';
  if (!event || event.isSalesActive === false) {
    statusReason = 'Tạm ngưng bán vé';
  } else if (event.registrationDeadline && now >= Date.parse(event.registrationDeadline)) {
    statusReason = 'Đã hết hạn đăng ký';
  } else if (event.startDate && now >= Date.parse(event.startDate)) {
    statusReason = 'Sự kiện đã bắt đầu';
  } else if (ticket?.isActive === false) {
    statusReason = 'Ngừng bán';
  } else if (remaining <= 0 || maxPerOrderCap === 0) {
    statusReason = 'Hết vé';
  }

  return {
    total,
    sold,
    remaining,
    maxPerOrderCap,
    orderLimit,
    isBookable: !statusReason && orderLimit > 0,
    statusReason,
  };
};

// Main Amphitheater generation algorithm identical to Web FE
const buildAmphitheaterLayout = (sortedTiers: TierMeta[]): AmphitheaterLayout => {
  if (!sortedTiers || sortedTiers.length === 0) {
    return {
      seats: [],
      viewBox: '0 0 640 320',
      seatRadius: 5,
      stagePath: 'M 384 20 L 476 20 L 484 40 Q 430 51 376 40 Z',
      stageIconTransform: { x: 394, y: 21, scale: 0.52 },
      stageTextX: 441,
      stageTextY: 33.5,
      stageFontSize: 9.5,
      vbWidth: 640,
      vbHeight: 320,
    };
  }

  const totalActualSeats = sortedTiers.reduce(
    (sum, t) => sum + Math.max(0, t.availability.total),
    0
  );

  const scaleFactor =
    totalActualSeats > MAX_VISUAL_SEATS_CAP
      ? MAX_VISUAL_SEATS_CAP / totalActualSeats
      : 1;

  const tierVisualTargets = sortedTiers.map((t) => {
    const rawTotal = Math.max(0, t.availability.total);
    if (rawTotal === 0) return 0;
    if (scaleFactor === 1) return rawTotal;
    return Math.max(5, Math.round(rawTotal * scaleFactor));
  });

  const totalVisualSeats = tierVisualTargets.reduce((a, b) => a + b, 0);

  // Exact focal center matching Web FE
  const centerX = 430;
  const centerY = -130;
  const baseRadius = 215;

  const isCompactEvent = totalVisualSeats <= 150;
  const wedgeSpan = isCompactEvent ? 12.0 : 13.2;
  const aisleAngle = isCompactEvent ? 4.2 : 3.6;
  const rowStep = isCompactEvent ? 14.5 : 13.5;
  const bandGap = isCompactEvent ? 21 : 18.5;
  const seatRadius = isCompactEvent ? 4.2 : 4.5;

  // 5 radial wedges (or 3 for tiny events < 35 seats) matching Web
  const wedgeDefs =
    totalVisualSeats < 35
      ? [
          {
            wedgeIdx: 0,
            code: '1',
            startAngle: -(wedgeSpan * 1.5 + aisleAngle),
            endAngle: -(wedgeSpan * 0.5 + aisleAngle),
          },
          {
            wedgeIdx: 1,
            code: '2',
            startAngle: -wedgeSpan * 0.5,
            endAngle: wedgeSpan * 0.5,
          },
          {
            wedgeIdx: 2,
            code: '3',
            startAngle: wedgeSpan * 0.5 + aisleAngle,
            endAngle: wedgeSpan * 1.5 + aisleAngle,
          },
        ]
      : [
          {
            wedgeIdx: 0,
            code: '1',
            startAngle: -(wedgeSpan * 2.5 + aisleAngle * 2),
            endAngle: -(wedgeSpan * 1.5 + aisleAngle * 2),
          },
          {
            wedgeIdx: 1,
            code: '2',
            startAngle: -(wedgeSpan * 1.5 + aisleAngle),
            endAngle: -(wedgeSpan * 0.5 + aisleAngle),
          },
          {
            wedgeIdx: 2,
            code: '3',
            startAngle: -wedgeSpan * 0.5,
            endAngle: wedgeSpan * 0.5,
          },
          {
            wedgeIdx: 3,
            code: '4',
            startAngle: wedgeSpan * 0.5 + aisleAngle,
            endAngle: wedgeSpan * 1.5 + aisleAngle,
          },
          {
            wedgeIdx: 4,
            code: '5',
            startAngle: wedgeSpan * 1.5 + aisleAngle * 2,
            endAngle: wedgeSpan * 2.5 + aisleAngle * 2,
          },
        ];

  const numWedges = wedgeDefs.length;

  const idealSeatsPerFullRow =
    totalVisualSeats < 35
      ? 14
      : totalVisualSeats <= 140
        ? 25
        : totalVisualSeats <= 280
          ? 33
          : 42;

  interface BlockRing {
    tierMeta: TierMeta;
    prefix: string;
    rowTotals: number[];
  }

  const blockRings: BlockRing[] = [];
  let ringLetterIdx = 0;
  let radiusTracker = baseRadius;

  sortedTiers.forEach((tierMeta, tierIdx) => {
    const targetSeats = tierVisualTargets[tierIdx];
    if (targetSeats <= 0) return;

    const totalTierRows = Math.max(
      1,
      Math.min(12, Math.round(targetSeats / idealSeatsPerFullRow))
    );

    const tierRadii: number[] = [];
    let tempR = radiusTracker;
    const splitAfterRow =
      (sortedTiers.length === 1 && totalTierRows >= 4) || totalTierRows >= 5
        ? Math.floor(totalTierRows / 2)
        : totalTierRows;

    for (let r = 0; r < totalTierRows; r++) {
      if (r === splitAfterRow) tempR += bandGap - rowStep;
      tierRadii.push(tempR);
      tempR += rowStep;
    }

    const allTierRowTotals = allocateByWeights(targetSeats, tierRadii).filter((c) => c > 0);

    if (splitAfterRow < allTierRowTotals.length) {
      blockRings.push({
        tierMeta,
        prefix: String.fromCharCode(65 + (ringLetterIdx % 26)),
        rowTotals: allTierRowTotals.slice(0, splitAfterRow),
      });
      ringLetterIdx += 1;
      blockRings.push({
        tierMeta,
        prefix: String.fromCharCode(65 + (ringLetterIdx % 26)),
        rowTotals: allTierRowTotals.slice(splitAfterRow),
      });
      ringLetterIdx += 1;
    } else {
      blockRings.push({
        tierMeta,
        prefix: String.fromCharCode(65 + (ringLetterIdx % 26)),
        rowTotals: allTierRowTotals,
      });
      ringLetterIdx += 1;
    }

    radiusTracker = tempR + bandGap - rowStep;
  });

  let currentRadius = baseRadius;
  const rawSeatsByTier = new Map<string, AmphitheaterSeat[]>();
  sortedTiers.forEach((t) => rawSeatsByTier.set(String(t.tier.id), []));

  const allSeats: AmphitheaterSeat[] = [];
  const sectorSeatCounters = new Map<string, number>();

  blockRings.forEach((ring) => {
    const { tierMeta, prefix, rowTotals } = ring;
    if (!rowTotals || rowTotals.length === 0) return;

    rowTotals.forEach((rowTotal) => {
      const radius = currentRadius;
      const wedgeCounts = distributeAcrossWedgesSymmetrically(rowTotal, numWedges);

      wedgeDefs.forEach((wedge, wIdx) => {
        const countInWedge = wedgeCounts[wIdx];
        if (countInWedge <= 0) return;

        const sectorCode = `${prefix}${wedge.code}`;
        const prevSectorCount = sectorSeatCounters.get(sectorCode) || 0;
        const spanDeg = wedge.endAngle - wedge.startAngle;

        for (let s = 0; s < countInWedge; s++) {
          let t = 0.5;
          if (countInWedge === 2) {
            t = s === 0 ? 0.25 : 0.75;
          } else if (countInWedge > 2) {
            t = s / (countInWedge - 1);
          }

          const angleDeg = wedge.startAngle + t * spanDeg;
          const angleRad = (angleDeg * Math.PI) / 180;

          const x = centerX + radius * Math.sin(angleRad);
          const y = centerY + radius * Math.cos(angleRad);

          const seatNumber = prevSectorCount + s + 1;
          const seatId = `${sectorCode}-${seatNumber}`;

          const seatObj: AmphitheaterSeat = {
            id: seatId,
            sectorCode,
            x: Number(x.toFixed(1)),
            y: Number(y.toFixed(1)),
            tier: tierMeta.tier,
            colorMeta: tierMeta.colorMeta,
            availability: tierMeta.availability,
            isBooked: false,
            isBookable: tierMeta.availability.isBookable,
          };

          allSeats.push(seatObj);
          const bucket = rawSeatsByTier.get(String(tierMeta.tier.id));
          if (bucket) bucket.push(seatObj);
        }

        sectorSeatCounters.set(sectorCode, prevSectorCount + countInWedge);
      });

      currentRadius += rowStep;
    });

    currentRadius += bandGap;
  });

  // Mark exact sold seats matching Web ranking
  sortedTiers.forEach((tierMeta) => {
    const bucket = rawSeatsByTier.get(String(tierMeta.tier.id)) || [];
    if (bucket.length === 0) return;

    const { total, sold } = tierMeta.availability;
    let visualSoldCount = 0;
    if (total <= 0 || sold >= total) {
      visualSoldCount = bucket.length;
    } else if (sold > 0) {
      if (bucket.length === total) {
        visualSoldCount = sold;
      } else {
        visualSoldCount = Math.min(
          bucket.length,
          Math.max(1, Math.round((sold / total) * bucket.length))
        );
      }
    }

    const ranked = [...bucket].sort((a, b) => {
      let ha = 0;
      let hb = 0;
      for (let i = 0; i < a.id.length; i++) ha = (ha * 31 + a.id.charCodeAt(i)) % 997;
      for (let i = 0; i < b.id.length; i++) hb = (hb * 31 + b.id.charCodeAt(i)) % 997;
      return ha - hb;
    });

    for (let i = 0; i < visualSoldCount; i++) {
      ranked[i].isBooked = true;
      ranked[i].isBookable = false;
    }
  });

  // Stage spans cleanly above the inner wedges with exact Web trapezoid
  const stageHalfTop = isCompactEvent ? 46 : 52;
  const stageHalfBottom = isCompactEvent ? 54 : 62;
  const stageTopY = 20;
  const stageSideBottomY = 40;
  const stageCurveCtrlY = 51;

  const stagePath = `M ${centerX - stageHalfTop} ${stageTopY} L ${centerX + stageHalfTop} ${stageTopY} L ${centerX + stageHalfBottom} ${stageSideBottomY} Q ${centerX} ${stageCurveCtrlY} ${centerX - stageHalfBottom} ${stageSideBottomY} Z`;

  const stageIconTransform = { x: centerX - 36, y: 21, scale: 0.52 };
  const stageTextX = centerX + 11;
  const stageTextY = 33.5;
  const stageFontSize = 9.5;

  let minX = centerX - stageHalfBottom;
  let maxX = centerX + stageHalfBottom;
  let minY = stageTopY;
  let maxY = stageCurveCtrlY + 40;

  allSeats.forEach((s) => {
    if (s.x - seatRadius < minX) minX = s.x - seatRadius;
    if (s.x + seatRadius > maxX) maxX = s.x + seatRadius;
    if (s.y - seatRadius < minY) minY = s.y - seatRadius;
    if (s.y + seatRadius > maxY) maxY = s.y + seatRadius;
  });

  const padX = 16;
  const padTop = 4;
  const padBottom = 12;
  const vbX = Math.floor(minX - padX);
  const vbY = Math.floor(minY - padTop);
  const vbW = Math.ceil(maxX - minX + padX * 2);
  const vbH = Math.ceil(maxY - minY + padTop + padBottom);

  return {
    seats: allSeats,
    viewBox: `${vbX} ${vbY} ${vbW} ${vbH}`,
    seatRadius,
    stagePath,
    stageIconTransform,
    stageTextX,
    stageTextY,
    stageFontSize,
    vbWidth: vbW,
    vbHeight: vbH,
  };
};

export default function SeatSelectionModal({
  visible,
  onClose,
  event,
  currentSelectedSeats = [],
  onConfirmSeats,
  maxSeatsAllowed = 8,
}: SeatSelectionModalProps) {
  const [selectedSeats, setSelectedSeats] = useState<SelectedSeat[]>(currentSelectedSeats);
  const [activeTierId, setActiveTierId] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  // Compute sorted tiers identical to Web FE
  const sortedTiers = useMemo<TierMeta[]>(() => {
    const raw = Array.isArray(event?.ticketTypes) ? event.ticketTypes : [];
    if (raw.length === 0) return [];

    const sorted = [...raw].sort((a, b) => {
      const diff = (Number(b.price) || 0) - (Number(a.price) || 0);
      if (diff !== 0) return diff;
      return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
    });

    return sorted.map((tier, idx) => {
      const colorMeta = TIER_COLORS[idx % TIER_COLORS.length];
      const availability = getTierAvailability(tier, event);
      return {
        tier,
        colorMeta,
        availability,
      };
    });
  }, [event]);

  // Compute Amphitheater layout identical to Web FE
  const amphitheaterLayout = useMemo(() => {
    return buildAmphitheaterLayout(sortedTiers);
  }, [sortedTiers]);

  // Sync initial incoming selected seats on modal open
  useEffect(() => {
    if (visible) {
      setSelectedSeats(currentSelectedSeats || []);
      setZoomLevel(1.0);
      setWarningMessage(null);
      if (currentSelectedSeats && currentSelectedSeats.length > 0) {
        setActiveTierId(currentSelectedSeats[0].tierId);
      } else if (sortedTiers.length > 0) {
        setActiveTierId(sortedTiers[0].tier.id);
      }
    }
  }, [visible, currentSelectedSeats, sortedTiers]);

  const totalAmount = useMemo(() => {
    return selectedSeats.reduce((sum, s) => sum + s.price, 0);
  }, [selectedSeats]);

  const activeTierMeta = useMemo(() => {
    if (selectedSeats.length > 0) {
      return sortedTiers.find((t) => t.tier.id === selectedSeats[0].tierId) || sortedTiers[0];
    }
    if (activeTierId) {
      return sortedTiers.find((t) => t.tier.id === activeTierId) || sortedTiers[0];
    }
    return sortedTiers[0];
  }, [selectedSeats, activeTierId, sortedTiers]);

  const selectedSectorLabels = useMemo(() => {
    if (!selectedSeats || selectedSeats.length === 0) return '';
    const sectors: string[] = [];
    selectedSeats.forEach((s) => {
      const sec = s.sectorCode || (s.id ? s.id.split('-')[0] : '');
      if (sec && !sectors.includes(sec)) {
        sectors.push(sec);
      }
    });
    if (sectors.length === 0) return '';
    sectors.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (sectors.length === 1) return `Khu vực ${sectors[0]}`;
    return `Khu vực ${sectors.join(', ')}`;
  }, [selectedSeats]);

  const handleSeatClick = useCallback(
    (seat: AmphitheaterSeat) => {
      setWarningMessage(null);

      if (seat.isBooked) {
        setWarningMessage(`Ghế ${seat.id} đã bán. Vui lòng chọn ghế khác.`);
        return;
      }

      if (!seat.isBookable) {
        setWarningMessage(seat.availability?.statusReason || 'Hạng vé này hiện không thể đặt.');
        return;
      }

      const isAlreadySelected = selectedSeats.some((s) => s.id === seat.id);
      if (isAlreadySelected) {
        setSelectedSeats((prev) => prev.filter((s) => s.id !== seat.id));
        return;
      }

      // If switching tier, switch selection to new tier like Web FE
      if (
        selectedSeats.length > 0 &&
        String(selectedSeats[0].tierId) !== String(seat.tier.id)
      ) {
        setActiveTierId(seat.tier.id);
        setSelectedSeats([
          {
            id: seat.id,
            sectorCode: seat.sectorCode,
            tierId: seat.tier.id,
            tierName: seat.tier.name,
            price: Number(seat.tier.price) || 0,
          },
        ]);
        return;
      }

      const limit = seat.availability?.orderLimit || maxSeatsAllowed;
      if (selectedSeats.length >= limit) {
        setWarningMessage(
          `Số lượng vé tối đa cho mỗi đơn ở hạng "${seat.tier.name}" là ${limit} vé.`
        );
        return;
      }

      setActiveTierId(seat.tier.id);
      setSelectedSeats((prev) => [
        ...prev,
        {
          id: seat.id,
          sectorCode: seat.sectorCode,
          tierId: seat.tier.id,
          tierName: seat.tier.name,
          price: Number(seat.tier.price) || 0,
        },
      ]);
    },
    [selectedSeats, maxSeatsAllowed]
  );

  const handleSelectTierCard = (tierMeta: TierMeta) => {
    setActiveTierId(tierMeta.tier.id);
    setWarningMessage(null);
  };

  const handleClearAll = () => {
    setSelectedSeats([]);
    setWarningMessage(null);
  };

  const handleConfirm = () => {
    if (selectedSeats.length === 0) {
      setWarningMessage('Vui lòng chọn ít nhất 1 ghế trước khi tiếp tục.');
      Alert.alert('Chưa chọn ghế', 'Vui lòng chọn ít nhất 1 chỗ ngồi trên sơ đồ.');
      return;
    }

    const primaryTier = sortedTiers.find((t) => t.tier.id === selectedSeats[0].tierId)?.tier;
    onConfirmSeats(selectedSeats, primaryTier);
    onClose();
  };

  const bannerUrl = resolveEventImageUrl(event?.bannerUrl || event?.thumbnailUrl);
  const formattedDate = formatDateWithTimezone(event?.startDate, event?.timezone);
  const formattedTime = formatTimeWithTimezone(event?.startDate, event?.timezone);
  const locationString = (event as { isOnline?: boolean; eventFormat?: string })?.isOnline ||
    (event as { eventFormat?: string })?.eventFormat === 'ONLINE'
    ? 'Trực tuyến (Online)'
    : [event?.venue, event?.city].filter(Boolean).join(', ');

  // Compute SVG dimensions based on viewport
  const baseSvgWidth = SCREEN_WIDTH - 48;
  const svgAspect = amphitheaterLayout.vbHeight / (amphitheaterLayout.vbWidth || 1);
  const baseSvgHeight = Math.max(260, Math.round(baseSvgWidth * svgAspect));
  const scaledWidth = baseSvgWidth * zoomLevel;
  const scaledHeight = baseSvgHeight * zoomLevel;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

        {/* ================= HEADER: ĐẶT VÉ SỰ KIỆN (100% MATCHING WEB) ================= */}
        <View style={styles.header}>
          <View style={styles.headerLeftTitle}>
            <Ticket size={24} color="#5C46E5" strokeWidth={2.4} />
            <Text style={styles.headerTitle}>Đặt vé sự kiện</Text>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            activeOpacity={0.7}
            accessibilityLabel="Đóng cửa sổ đặt vé"
          >
            <X size={20} color="#64748B" />
          </TouchableOpacity>
        </View>

        {/* ================= MAIN SCROLLABLE CONTENT ================= */}
        <ScrollView
          style={styles.mainContainer}
          contentContainerStyle={styles.mainContent}
          showsVerticalScrollIndicator={false}
        >
          {/* 1. EVENT SUMMARY CARD (MATCHING WEB bg-[#f6f6fb]) */}
          {event && (
            <View style={styles.eventSummaryCard}>
              {bannerUrl ? (
                <Image source={{ uri: bannerUrl }} style={styles.eventThumbnail} resizeMode="cover" />
              ) : (
                <View style={[styles.eventThumbnail, styles.eventPlaceholder]}>
                  <Ticket size={24} color="#818CF8" />
                </View>
              )}

              <View style={styles.eventInfoBox}>
                <Text style={styles.eventTitle} numberOfLines={2}>
                  {event.title}
                </Text>

                <View style={styles.eventMetaRow}>
                  <Calendar size={13} color="#64748B" />
                  <Text style={styles.eventMetaText} numberOfLines={1}>
                    {formattedDate}
                  </Text>
                  {formattedTime && (
                    <>
                      <Clock size={13} color="#64748B" style={{ marginLeft: 6 }} />
                      <Text style={styles.eventMetaText}>{formattedTime}</Text>
                    </>
                  )}
                </View>

                {locationString ? (
                  <View style={styles.eventMetaRow}>
                    <MapPin size={13} color="#64748B" />
                    <Text style={styles.eventMetaText} numberOfLines={1}>
                      {locationString}
                    </Text>
                  </View>
                ) : null}

                {/* Event Category Tag */}
                <View style={styles.categoryPill}>
                  <Music size={11} color="#5C46E5" />
                  <Text style={styles.categoryPillText}>{event.category || 'SỰ KIỆN'}</Text>
                </View>
              </View>
            </View>
          )}

          {/* 2. SECTION TITLE & LEGEND (100% MATCHING WEB) */}
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Armchair size={18} color="#5C46E5" />
              <Text style={styles.sectionTitle}>Chọn khu vực ghế</Text>
            </View>

            {/* Legend row with color dots identical to Web FE */}
            <View style={styles.legendWrapper}>
              {sortedTiers.map((tierMeta) => (
                <TouchableOpacity
                  key={tierMeta.tier.id}
                  style={styles.legendItem}
                  onPress={() => handleSelectTierCard(tierMeta)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.legendDot, { backgroundColor: tierMeta.colorMeta.dotHex }]} />
                  <Text style={styles.legendText}>{tierMeta.tier.name}</Text>
                </TouchableOpacity>
              ))}
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: SELECTED_SEAT_COLOR }]} />
                <Text style={[styles.legendText, { color: '#C2410C', fontWeight: '700' }]}>
                  Đang chọn
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#d5d9e0' }]} />
                <Text style={styles.legendText}>Đã bán</Text>
              </View>
            </View>
          </View>

          {/* 3. FAN-SHAPED AMPHITHEATER SEAT MAP VIEWPORT (100% EXACT WEB SVG) */}
          <View style={styles.viewportContainer}>
            {/* Left Floating Zoom Control Pill matching Web */}
            <View style={styles.zoomControlPill}>
              <TouchableOpacity
                style={styles.zoomBtn}
                onPress={() => setZoomLevel((z) => Math.min(2.0, +(z + 0.2).toFixed(2)))}
                activeOpacity={0.7}
              >
                <Plus size={14} color="#475569" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.zoomBtn}
                onPress={() => setZoomLevel((z) => Math.max(0.85, +(z - 0.2).toFixed(2)))}
                activeOpacity={0.7}
              >
                <Minus size={14} color="#475569" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.zoomBtn}
                onPress={() => setZoomLevel(1.0)}
                activeOpacity={0.7}
              >
                <RotateCcw size={12} color="#475569" />
              </TouchableOpacity>
            </View>

            {/* 2D Scrollable Container for Amphitheater Seating Bowl */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={true}
              contentContainerStyle={styles.amphitheaterScrollContainer}
            >
              <View style={{ width: scaledWidth, height: scaledHeight, alignItems: 'center', justifyContent: 'center' }}>
                <Svg
                  viewBox={amphitheaterLayout.viewBox}
                  width={scaledWidth}
                  height={scaledHeight}
                >
                  {/* Curved Trapezoid Stage (Matching Web fill="#4b4e54") */}
                  <G>
                    <Path
                      d={amphitheaterLayout.stagePath}
                      fill="#4b4e54"
                    />
                    {/* Stage Spotlight Icon matching Web */}
                    <G
                      x={amphitheaterLayout.stageIconTransform.x}
                      y={amphitheaterLayout.stageIconTransform.y}
                      scale={amphitheaterLayout.stageIconTransform.scale}
                    >
                      <Polygon points="8,18 2,30 14,30" fill="rgba(255,255,255,0.45)" />
                      <Polygon points="22,18 16,30 28,30" fill="rgba(255,255,255,0.45)" />
                      <Circle cx={8} cy={17} r={2.5} fill="#ffffff" />
                      <Circle cx={22} cy={17} r={2.5} fill="#ffffff" />
                      <Rect x={0} y={30} width={30} height={3} rx={1.5} fill="#ffffff" />
                    </G>
                    {/* Stage Text */}
                    <SvgText
                      x={amphitheaterLayout.stageTextX}
                      y={amphitheaterLayout.stageTextY + 3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={amphitheaterLayout.stageFontSize}
                      fontWeight="800"
                      letterSpacing="0.6"
                    >
                      SÂN KHẤU
                    </SvgText>
                  </G>

                  {/* Amphitheater Radial Seats matching Web */}
                  <G>
                    {amphitheaterLayout.seats.map((seat) => {
                      const isSelected = selectedSeats.some((s) => s.id === seat.id);
                      const isActiveTier =
                        selectedSeats.length === 0 ||
                        !activeTierMeta ||
                        String(seat.tier.id) === String(activeTierMeta.tier.id);

                      const fillHex = seat.isBooked
                        ? '#d5d9e0'
                        : isSelected
                          ? SELECTED_SEAT_COLOR
                          : seat.colorMeta.dotHex;

                      const baseR = amphitheaterLayout.seatRadius;
                      const visualR = isSelected ? +(baseR * 1.3).toFixed(2) : baseR;
                      const opacity = seat.isBooked ? 0.8 : isActiveTier ? 1.0 : 0.65;

                      return (
                        <G
                          key={seat.id}
                          onPress={() => handleSeatClick(seat)}
                        >
                          {/* Invisible expanded hit-target circle for effortless mobile tapping */}
                          <Circle
                            cx={seat.x}
                            cy={seat.y}
                            r={Math.max(12, baseR * 2.4)}
                            fill="transparent"
                          />
                          {/* Visual circle dot */}
                          <Circle
                            cx={seat.x}
                            cy={seat.y}
                            r={visualR}
                            fill={fillHex}
                            opacity={opacity}
                          />
                        </G>
                      );
                    })}
                  </G>
                </Svg>
              </View>
            </ScrollView>
          </View>

          {/* 4. GUIDANCE / WARNING NOTE (MATCHING WEB) */}
          <View style={[styles.guidanceRow, warningMessage ? styles.warningBox : null]}>
            <Info size={15} color={warningMessage ? '#D97706' : '#5C46E5'} style={{ marginTop: 1 }} />
            <Text style={[styles.guidanceText, warningMessage ? styles.warningText : null]}>
              {warningMessage ||
                `Vui lòng chọn khu vực và ghế mong muốn. Số lượng vé tối đa cho mỗi đơn là ${activeTierMeta?.availability?.orderLimit || maxSeatsAllowed} vé.`}
            </Text>
          </View>

          {/* 5. THÔNG TIN VÉ (RADIO TIER CARDS FROM API - MATCHING WEB) */}
          <View style={styles.panelSection}>
            <View style={styles.panelTitleRow}>
              <Ticket size={18} color="#5C46E5" strokeWidth={2.2} />
              <Text style={styles.panelTitle}>Thông tin vé</Text>
            </View>

            <View style={styles.tierCardsCol}>
              {sortedTiers.map((tierMeta) => {
                const { tier, availability } = tierMeta;
                const isSelectedTier =
                  selectedSeats.length > 0 &&
                  String(selectedSeats[0]?.tierId) === String(tier.id);
                const isViewingTier =
                  selectedSeats.length === 0 &&
                  String(activeTierMeta?.tier?.id) === String(tier.id);

                return (
                  <TouchableOpacity
                    key={tier.id}
                    style={[
                      styles.tierCard,
                      isSelectedTier && styles.tierCardSelected,
                      !isSelectedTier && isViewingTier && styles.tierCardViewing,
                      !availability.isBookable && { opacity: 0.6 },
                    ]}
                    onPress={() => handleSelectTierCard(tierMeta)}
                    activeOpacity={0.8}
                  >
                    {isSelectedTier && (
                      <View style={styles.selectedBadgePill}>
                        <Text style={styles.selectedBadgePillText}>Đang chọn</Text>
                      </View>
                    )}
                    {!isSelectedTier && isViewingTier && (
                      <View style={styles.viewingBadgePill}>
                        <Text style={styles.viewingBadgePillText}>Đang xem khu vực</Text>
                      </View>
                    )}

                    <View style={styles.tierCardContent}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.tierCardName}>{tier.name}</Text>
                        <Text style={styles.tierCardQuota}>
                          {availability.isBookable
                            ? `Còn ${availability.remaining}/${availability.total} vé`
                            : availability.statusReason}
                        </Text>
                      </View>

                      <View style={styles.tierCardPriceBox}>
                        <Text style={styles.tierCardPrice}>{formatPrice(tier.price)}</Text>
                        <Text style={styles.tierCardPriceUnit}>/ vé</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 6. VÉ ĐÃ CHỌN (MATCHING WEB ShoppingCart CARD) */}
          <View style={styles.panelSection}>
            <View style={styles.panelTitleRow}>
              <ShoppingCart size={18} color="#5C46E5" />
              <Text style={styles.panelTitle}>Vé đã chọn</Text>
            </View>

            {selectedSeats.length === 0 ? (
              <View style={styles.emptySelectedBox}>
                <Text style={styles.emptySelectedText}>
                  Chưa chọn ghế nào. Nhấn vào chấm ghế trên sơ đồ hoặc chọn hạng vé phía trên.
                </Text>
              </View>
            ) : (
              <View style={styles.selectedSummaryCard}>
                <View style={styles.summaryTopRow}>
                  <Text style={styles.summaryTierTitle}>
                    {activeTierMeta?.tier?.name}
                    {selectedSectorLabels ? ` – ${selectedSectorLabels}` : ''}
                  </Text>
                  <TouchableOpacity
                    onPress={handleClearAll}
                    style={styles.clearAllBtn}
                    activeOpacity={0.7}
                  >
                    <X size={16} color="#64748B" />
                  </TouchableOpacity>
                </View>

                <Text style={styles.summarySeatsText}>
                  Ghế: {selectedSeats.map((s) => s.id).join(', ')}
                </Text>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryBottomRow}>
                  <Text style={styles.summaryCountLabel}>
                    Số lượng:{' '}
                    <Text style={styles.summaryCountBold}>{selectedSeats.length}</Text>
                  </Text>
                  <Text style={styles.summaryTotalValue}>{formatPrice(totalAmount)}</Text>
                </View>
              </View>
            )}
          </View>
        </ScrollView>

        {/* ================= 7. BOTTOM PANEL: TỔNG TIỀN & TIẾN HÀNH THANH TOÁN (MATCHING WEB) ================= */}
        <View style={styles.stickyBottomPanel}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Tổng tiền</Text>
            <Text style={styles.totalValue}>
              {selectedSeats.length === 0 ? '0đ' : formatPrice(totalAmount)}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.checkoutBtn,
              selectedSeats.length === 0 && styles.checkoutBtnDisabled,
            ]}
            onPress={handleConfirm}
            disabled={selectedSeats.length === 0}
            activeOpacity={0.88}
          >
            <Text style={styles.checkoutBtnText}>
              {selectedSeats.length > 0 ? 'Tiến hành thanh toán' : 'Vui lòng chọn ghế trên sơ đồ'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  headerLeftTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  mainContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  mainContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
    gap: 16,
  },
  eventSummaryCard: {
    flexDirection: 'row',
    backgroundColor: '#F6F6FB',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEF2FF',
    padding: 12,
    gap: 12,
    alignItems: 'center',
  },
  eventThumbnail: {
    width: 78,
    height: 78,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  eventPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2FF',
  },
  eventInfoBox: {
    flex: 1,
    gap: 4,
  },
  eventTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 20,
  },
  eventMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eventMetaText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E0E7FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
    marginTop: 2,
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5C46E5',
  },
  sectionHeader: {
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  legendWrapper: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingTop: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '500',
  },
  viewportContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 14,
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    minHeight: 280,
  },
  zoomControlPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    zIndex: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    flexDirection: 'column',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  zoomBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  amphitheaterScrollContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  guidanceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 4,
  },
  guidanceText: {
    flex: 1,
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
    fontWeight: '500',
  },
  warningBox: {
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warningText: {
    color: '#B45309',
    fontWeight: '600',
  },
  panelSection: {
    gap: 10,
  },
  panelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  tierCardsCol: {
    gap: 10,
  },
  tierCard: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 14,
    backgroundColor: '#FFFFFF',
    position: 'relative',
  },
  tierCardSelected: {
    borderWidth: 2,
    borderColor: '#5C46E5',
    backgroundColor: '#F4F3FE',
  },
  tierCardViewing: {
    borderWidth: 1.5,
    borderColor: '#A5B4FC',
    backgroundColor: '#EEF2FF',
  },
  selectedBadgePill: {
    position: 'absolute',
    top: -10,
    right: 14,
    backgroundColor: '#E0DDFB',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  selectedBadgePillText: {
    color: '#4F46E5',
    fontSize: 10,
    fontWeight: '700',
  },
  viewingBadgePill: {
    position: 'absolute',
    top: -10,
    right: 14,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  viewingBadgePillText: {
    color: '#4338CA',
    fontSize: 10,
    fontWeight: '700',
  },
  tierCardContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tierCardName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  tierCardQuota: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  tierCardPriceBox: {
    alignItems: 'flex-end',
  },
  tierCardPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  tierCardPriceUnit: {
    fontSize: 11,
    color: '#94A3B8',
  },
  emptySelectedBox: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySelectedText: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
  },
  selectedSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 8,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryTierTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
  },
  clearAllBtn: {
    padding: 4,
  },
  summarySeatsText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  summaryDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 4,
  },
  summaryBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryCountLabel: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  summaryCountBold: {
    color: '#0F172A',
    fontWeight: '800',
  },
  summaryTotalValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  stickyBottomPanel: {
    backgroundColor: '#F7F7FC',
    borderTopWidth: 1,
    borderTopColor: '#EEF2FF',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '900',
    color: '#4F46E5',
  },
  checkoutBtn: {
    backgroundColor: '#5C46E5',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  checkoutBtnDisabled: {
    backgroundColor: '#CBD5E1',
    shadowOpacity: 0,
    elevation: 0,
  },
  checkoutBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
