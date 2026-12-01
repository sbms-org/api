import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('booking_offers')
export class BookingOffer {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'booking_id', type: 'char', length: 36 })
  bookingId: string;

  @Column({ name: 'created_by', type: 'char', length: 36 })
  createdBy: string;

  @Column({ name: 'offer_type', type: 'varchar', length: 12, default: 'provider_quote' })
  offerType: string;

  @Column({ name: 'amount_minor', type: 'bigint', default: 0 })
  amountMinor: string;

  @Column({ type: 'char', length: 3, default: 'ETB' })
  currency: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  terms: string | null;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status: string;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3, nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'responded_at', type: 'datetime', precision: 3, nullable: true })
  respondedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
