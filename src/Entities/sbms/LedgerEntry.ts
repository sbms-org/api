import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('ledger_entries')
export class LedgerEntry {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'entry_key', type: 'varchar', length: 255, unique: true })
  entryKey: string;

  @Column({ type: 'varchar', length: 50 })
  type: string;

  @Column({ name: 'reference_id', type: 'char', length: 36 })
  referenceId: string;

  @Column({ name: 'reference_type', type: 'varchar', length: 50 })
  referenceType: string;

  @Column({ name: 'party_id', type: 'char', length: 36 })
  partyId: string;

  @Column({ name: 'amount_minor', type: 'bigint' })
  amountMinor: string;

  @Column({ type: 'varchar', length: 6 })
  direction: string;

  @Column({ name: 'balance_after_minor', type: 'bigint', default: 0 })
  balanceAfterMinor: string;

  @Column({ type: 'char', length: 3, default: 'ETB' })
  currency: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @CreateDateColumn({ name: 'occurred_at', type: 'datetime', precision: 3 })
  occurredAt: Date;
}
