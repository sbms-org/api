import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('service_media')
export class ServiceMedia {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'service_id', type: 'char', length: 36 })
  serviceId: string;

  @Column({ type: 'varchar', length: 500 })
  url: string;

  @Column({ name: 'storage_key', type: 'varchar', length: 255, nullable: true })
  storageKey: string | null;

  @Column({ name: 'media_type', type: 'enum', enum: ['image', 'video'], default: 'image' })
  mediaType: string;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
