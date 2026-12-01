import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('bookings')
export class Booking {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'client_id', type: 'char', length: 36 })
  clientId: string;

  @Column({ name: 'provider_id', type: 'char', length: 36 })
  providerId: string;

  @Column({ name: 'provider_user_id', type: 'char', length: 36 })
  providerUserId: string;

  @Column({ name: 'scheduling_resource_id', type: 'char', length: 36 })
  schedulingResourceId: string;

  @Column({ name: 'company_id', type: 'char', length: 36, nullable: true })
  companyId: string | null;

  @Column({ name: 'assigned_staff_id', type: 'char', length: 36, nullable: true })
  assignedStaffId: string | null;

  @Column({ name: 'broker_id', type: 'char', length: 36, nullable: true })
  brokerId: string | null;

  @Column({ name: 'service_id', type: 'char', length: 36 })
  serviceId: string;

  @Column({ type: 'varchar', length: 16, default: 'provider_comes' })
  mode: string;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status: string;

  /**
   * active_hold is a STORED generated column in MySQL.
   * TypeORM cannot write to it; select it as read-only.
   */
  @Column({ name: 'active_hold', type: 'tinyint', insert: false, update: false, select: true })
  activeHold: number;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  lat: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  lng: string | null;

  @Column({ name: 'address_text', type: 'varchar', length: 255, nullable: true })
  addressText: string | null;

  @Column({ name: 'starts_at', type: 'datetime', precision: 3 })
  startsAt: Date;

  @Column({ name: 'ends_at', type: 'datetime', precision: 3 })
  endsAt: Date;

  @Column({ name: 'scheduled_start', type: 'datetime', precision: 3, nullable: true })
  scheduledStart: Date | null;

  @Column({ name: 'scheduled_end', type: 'datetime', precision: 3, nullable: true })
  scheduledEnd: Date | null;

  @Column({ name: 'actual_start', type: 'datetime', precision: 3, nullable: true })
  actualStart: Date | null;

  @Column({ name: 'actual_end', type: 'datetime', precision: 3, nullable: true })
  actualEnd: Date | null;

  @Column({ name: 'blocked_from', type: 'datetime', precision: 3 })
  blockedFrom: Date;

  @Column({ name: 'blocked_until', type: 'datetime', precision: 3 })
  blockedUntil: Date;

  @Column({ name: 'price_minor', type: 'bigint', default: 0 })
  priceMinor: string;

  @Column({ name: 'travel_fee_minor', type: 'bigint', default: 0 })
  travelFeeMinor: string;

  /**
   * total_minor is a STORED generated column (price_minor + travel_fee_minor).
   * Read-only.
   */
  @Column({ name: 'total_minor', type: 'bigint', insert: false, update: false, select: true })
  totalMinor: string;

  @Column({ type: 'char', length: 3, default: 'ETB' })
  currency: string;

  @Column({ name: 'platform_fee_minor', type: 'bigint', nullable: true })
  platformFeeMinor: string | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 255, nullable: true })
  idempotencyKey: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason: string | null;

  @Column({ name: 'cancelled_by', type: 'char', length: 36, nullable: true })
  cancelledBy: string | null;

  @Column({ name: 'cancelled_at', type: 'datetime', precision: 3, nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'completed_at', type: 'datetime', precision: 3, nullable: true })
  completedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
