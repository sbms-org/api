import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('verifications')
export class Verification {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 50, default: 'identity' })
  type: string;

  @Column({ name: 'level_requested', type: 'tinyint', unsigned: true, default: 0 })
  levelRequested: number;

  @Column({ name: 'document_keys', type: 'json', nullable: true })
  documentKeys: object | null;

  @Column({ name: 'document_url', type: 'varchar', length: 500, nullable: true })
  documentUrl: string | null;

  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status: string;

  @Column({ name: 'reviewer_id', type: 'char', length: 36, nullable: true })
  reviewerId: string | null;

  @Column({ name: 'reviewed_at', type: 'datetime', precision: 3, nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'rejection_reason', type: 'varchar', length: 500, nullable: true })
  rejectionReason: string | null;

  @Column({ name: 'submitted_at', type: 'datetime', precision: 3 })
  submittedAt: Date;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3, nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
