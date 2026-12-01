import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('check_ins')
export class CheckIn {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'booking_id', type: 'char', length: 36 })
  bookingId: string;

  @Column({ type: 'enum', enum: ['check_in', 'check_out'], default: 'check_in' })
  type: string;

  @Column({ name: 'actor_id', type: 'char', length: 36 })
  actorId: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  code: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  lat: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  lng: string | null;

  @CreateDateColumn({ name: 'occurred_at', type: 'datetime', precision: 3 })
  occurredAt: Date;
}
