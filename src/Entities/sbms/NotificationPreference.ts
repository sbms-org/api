import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('notification_preferences')
export class NotificationPreference {
  @PrimaryColumn({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @Column({ name: 'push_enabled', type: 'tinyint', default: 1 })
  pushEnabled: number;

  @Column({ name: 'sms_enabled', type: 'tinyint', default: 1 })
  smsEnabled: number;

  @Column({ name: 'email_enabled', type: 'tinyint', default: 1 })
  emailEnabled: number;

  @Column({ name: 'booking_updates', type: 'tinyint', default: 1 })
  bookingUpdates: number;

  @Column({ type: 'tinyint', default: 0 })
  marketing: number;

  @Column({ name: 'quiet_hours', type: 'json', nullable: true })
  quietHours: object | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
