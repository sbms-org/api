import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('role_permissions')
export class RolePermission {
  @PrimaryColumn({ name: 'role_id', type: 'char', length: 36 })
  roleId: string;

  @PrimaryColumn({ name: 'permission_id', type: 'char', length: 36 })
  permissionId: string;

  @Column({ type: 'varchar', length: 20 })
  scope: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
