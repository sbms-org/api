import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('provider_working_hours')
export class ProviderWorkingHours {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'provider_id', type: 'char', length: 36 })
  providerId: string;

  @Column({ type: 'tinyint', unsigned: true })
  weekday: number;

  @Column({ name: 'start_min', type: 'smallint', unsigned: true, default: 540 })
  startMin: number;

  @Column({ name: 'end_min', type: 'smallint', unsigned: true, default: 1020 })
  endMin: number;

  @Column({ name: 'slot_min', type: 'smallint', unsigned: true, default: 30 })
  slotMin: number;

  @Column({ name: 'is_active', type: 'tinyint', default: 1 })
  isActive: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
