import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('services')
export class Service {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'provider_id', type: 'char', length: 36 })
  providerId: string;

  @Column({ name: 'category_id', type: 'char', length: 36 })
  categoryId: string;

  @Column({ type: 'varchar', length: 150, default: '' })
  title: string;

  @Column({ name: 'description', type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'pricing_model', type: 'varchar', length: 12, default: 'fixed' })
  pricingModel: string;

  @Column({ name: 'base_price_minor', type: 'bigint', default: 0 })
  basePriceMinor: string;

  @Column({ type: 'char', length: 3, default: 'ETB' })
  currency: string;

  @Column({ name: 'duration_min', type: 'int', unsigned: true, nullable: true })
  durationMin: number | null;

  @Column({ name: 'is_remote', type: 'tinyint', default: 0 })
  isRemote: number;

  @Column({ name: 'is_active', type: 'tinyint', default: 1 })
  isActive: number;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @Column({ name: 'deleted_at', type: 'datetime', precision: 3, nullable: true })
  deletedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
