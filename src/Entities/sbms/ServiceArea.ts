import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('service_areas')
export class ServiceArea {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'provider_id', type: 'char', length: 36 })
  providerId: string;

  @Column({ type: 'varchar', length: 10, default: 'radius' })
  kind: string;

  @Column({ name: 'center_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  centerLat: string | null;

  @Column({ name: 'center_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  centerLng: string | null;

  @Column({ name: 'radius_m', type: 'int', unsigned: true, nullable: true })
  radiusM: number | null;

  @Column({ name: 'radius_km', type: 'decimal', precision: 6, scale: 2, nullable: true })
  radiusKm: string | null;

  @Column({ name: 'bbox_min_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  bboxMinLat: string | null;

  @Column({ name: 'bbox_max_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  bboxMaxLat: string | null;

  @Column({ name: 'bbox_min_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  bboxMinLng: string | null;

  @Column({ name: 'bbox_max_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  bboxMaxLng: string | null;

  @Column({ name: 'is_default', type: 'tinyint', default: 0 })
  isDefault: number;

  @Column({ name: 'is_active', type: 'tinyint', default: 1 })
  isActive: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
