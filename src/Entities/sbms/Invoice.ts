import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('invoices')
export class Invoice {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'booking_id', type: 'char', length: 36 })
  bookingId: string;

  @Column({ name: 'payment_id', type: 'char', length: 36, nullable: true })
  paymentId: string | null;

  @Column({ name: 'invoice_number', type: 'varchar', length: 50, unique: true })
  invoiceNumber: string;

  @Column({ name: 'issued_to', type: 'char', length: 36 })
  issuedTo: string;

  @Column({ name: 'issued_by', type: 'char', length: 36 })
  issuedBy: string;

  @Column({ name: 'subtotal_minor', type: 'bigint', default: 0 })
  subtotalMinor: string;

  @Column({ name: 'fee_minor', type: 'bigint', default: 0 })
  feeMinor: string;

  @Column({ name: 'tax_minor', type: 'bigint', default: 0 })
  taxMinor: string;

  @Column({ name: 'total_minor', type: 'bigint', default: 0 })
  totalMinor: string;

  @Column({ type: 'char', length: 3, default: 'ETB' })
  currency: string;

  @Column({ type: 'varchar', length: 10, default: 'draft' })
  status: string;

  @Column({ name: 'issued_at', type: 'datetime', precision: 3, nullable: true })
  issuedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
