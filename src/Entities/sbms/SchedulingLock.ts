import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('scheduling_locks')
export class SchedulingLock {
  @PrimaryColumn({ name: 'resource_id', type: 'char', length: 36 })
  resourceId: string;

  @Column({ name: 'resource_type', type: 'varchar', length: 10, default: 'provider' })
  resourceType: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
