import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('provider_badges')
export class ProviderBadge {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'provider_id', type: 'char', length: 36 })
  providerId: string;

  @Column({ name: 'badge_type', type: 'varchar', length: 50 })
  badgeType: string;

  @Column({ name: 'badge_code', type: 'varchar', length: 40, nullable: true })
  badgeCode: string | null;

  @Column({ name: 'granted_by', type: 'char', length: 36, nullable: true })
  grantedBy: string | null;

  @CreateDateColumn({ name: 'granted_at', type: 'datetime', precision: 3 })
  grantedAt: Date;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3, nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'revoked_at', type: 'datetime', precision: 3, nullable: true })
  revokedAt: Date | null;
}
