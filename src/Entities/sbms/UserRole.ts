import {
  Entity,
  PrimaryColumn,
  Column,
} from 'typeorm';

@Entity('user_roles')
export class UserRole {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @Column({ name: 'role_id', type: 'char', length: 36 })
  roleId: string;

  @Column({ name: 'company_id', type: 'char', length: 36, nullable: true })
  companyId: string | null;

  @Column({ name: 'scope_key', type: 'varchar', length: 37, default: '' })
  scopeKey: string;

  @Column({ name: 'granted_by', type: 'char', length: 36, nullable: true })
  grantedBy: string | null;

  @Column({ name: 'granted_at', type: 'datetime', precision: 3 })
  grantedAt: Date;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3, nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'is_active', type: 'tinyint', default: 1 })
  isActive: number;
}
