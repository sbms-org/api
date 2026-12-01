import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('provider_profiles')
export class ProviderProfile {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'user_id', type: 'char', length: 36, unique: true })
  userId: string;

  @Column({ name: 'company_id', type: 'char', length: 36, nullable: true })
  companyId: string | null;

  @Column({ name: 'display_name', type: 'varchar', length: 120, default: '' })
  displayName: string;

  @Column({ type: 'text', nullable: true })
  bio: string | null;

  @Column({ name: 'years_experience', type: 'tinyint', default: 0 })
  yearsExperience: number;

  @Column({ name: 'verification_level', type: 'tinyint', default: 0 })
  verificationLevel: number;

  @Column({ name: 'avg_rating', type: 'decimal', precision: 3, scale: 2, default: '0.00' })
  avgRating: string;

  @Column({ name: 'rating_count', type: 'int', default: 0 })
  ratingCount: number;

  @Column({ name: 'total_bookings', type: 'int', default: 0 })
  totalBookings: number;

  @Column({ name: 'completion_rate', type: 'decimal', precision: 4, scale: 3, default: '0' })
  completionRate: string;

  @Column({ name: 'service_radius_m', type: 'int', unsigned: true, default: 5000 })
  serviceRadiusM: number;

  @Column({ name: 'is_available', type: 'tinyint', default: 1 })
  isAvailable: number;

  @Column({ name: 'is_public', type: 'tinyint', default: 0 })
  isPublic: number;

  @Column({ name: 'accepting_bookings', type: 'tinyint', default: 1 })
  acceptingBookings: number;

  @Column({ name: 'home_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  homeLat: string | null;

  @Column({ name: 'home_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  homeLng: string | null;

  @Column({ name: 'response_rate', type: 'decimal', precision: 5, scale: 2, default: '0' })
  responseRate: string;

  @Column({ name: 'response_time_minutes', type: 'int', default: 0 })
  responseTimeMinutes: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
