import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('booking_status_history')
export class BookingStatusHistory {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'booking_id', type: 'char', length: 36 })
  bookingId: string;

  @Column({ name: 'from_status', type: 'varchar', length: 30, nullable: true })
  fromStatus: string | null;

  @Column({ name: 'to_status', type: 'varchar', length: 30 })
  toStatus: string;

  @Column({ name: 'actor_id', type: 'char', length: 36, nullable: true })
  actorId: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  @Column({ type: 'json', nullable: true })
  metadata: object | null;

  @CreateDateColumn({ name: 'occurred_at', type: 'datetime', precision: 3 })
  occurredAt: Date;
}
