import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('payouts')
export class Payout {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'provider_user_id', type: 'char', length: 36 })
  providerUserId: string;

  @Column({ name: 'amount_minor', type: 'bigint' })
  amountMinor: string;

  @Column({ type: 'char', length: 3, default: 'ETB' })
  currency: string;

  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status: string;

  @Column({ name: 'requested_at', type: 'datetime', precision: 3 })
  requestedAt: Date;

  @Column({ name: 'processed_at', type: 'datetime', precision: 3, nullable: true })
  processedAt: Date | null;

  @Column({ name: 'processed_by', type: 'char', length: 36, nullable: true })
  processedBy: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reference: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
