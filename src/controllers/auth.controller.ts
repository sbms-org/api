import jwt from 'jwt-simple';
import moment from 'moment';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { User } from '../Entities/user';
import { dataSource } from '../configurations/db.config';

class Auth {
  /** Maximum failed OTP attempts before the code is invalidated. */
  private static readonly OTP_MAX_ATTEMPTS = 5;

  /** OTP TTL in minutes. */
  private static readonly OTP_TTL_MINUTES = 10;

  public sendOtp = async (mobile: string, force = false) => {
    const user = await dataSource.getRepository(User).findOneBy({ mobile });
    if (!user) throw new Error('User not found');

    // Block OTP when account isn't active, unless forced (e.g. registration flow).
    if (!force && user.status && user.status !== 'ACTIVE') {
      const err = new Error(
        user.status === 'PENDING' ? 'Account pending approval' : 'Account is inactive',
      );
      (err as any).status = 403;
      (err as any).errorCode = user.status === 'PENDING' ? 'ACCOUNT_PENDING' : 'ACCOUNT_INACTIVE';
      throw err;
    }

    // Generate a cryptographically random 6-digit code.
    const rawCode = String(crypto.randomInt(100000, 1000000));
    const saltRounds = 10;
    const codeHash = await bcrypt.hash(rawCode, saltRounds);
    const expires = moment().add(Auth.OTP_TTL_MINUTES, 'minutes').toDate();

    // Store the hash, not the plaintext code (CS-03).
    user.otp_code = codeHash;
    user.otp_expires = expires;
    await user.save();

    // TODO: send via SMS/email provider — log to debug only (never log OTP in production).
    if (process.env.NODE_ENV === 'development') {
      console.log(`[dev] OTP for ${mobile}: ${rawCode}`);
    }

    return {
      message: 'OTP sent successfully',
    };
  };

  public verifyOtp = async (mobile: string, otp: string) => {
    const repo = dataSource.getRepository(User);
    const user = await repo.findOneBy({ mobile });

    if (!user || !user.otp_code || !user.otp_expires) {
      const err = new Error('Invalid OTP or Phone Number');
      (err as any).status = 400;
      (err as any).errorCode = 'INVALID_OTP';
      throw err;
    }

    // CS-03: reject expired OTP.
    if (user.otp_expires < new Date()) {
      const err = new Error('OTP has expired');
      (err as any).status = 400;
      (err as any).errorCode = 'OTP_EXPIRED';
      throw err;
    }

    // CS-03: reject after too many failed attempts.
    const attempts = (user as any).otp_attempts ?? 0;
    if (attempts >= Auth.OTP_MAX_ATTEMPTS) {
      const err = new Error('Too many OTP attempts — request a new code');
      (err as any).status = 400;
      (err as any).errorCode = 'OTP_MAX_ATTEMPTS';
      throw err;
    }

    // CS-03: constant-time comparison via bcrypt.
    const matches = await bcrypt.compare(otp, user.otp_code);

    if (!matches) {
      // Increment failed attempt counter.
      (user as any).otp_attempts = attempts + 1;
      await repo.save(user);

      const err = new Error('Invalid OTP or Phone Number');
      (err as any).status = 400;
      (err as any).errorCode = 'INVALID_OTP';
      throw err;
    }

    // Ensure user is active before issuing token.
    if (user.status && user.status !== 'ACTIVE') {
      if (user.status === 'PENDING') {
        const err = new Error('Account pending approval');
        (err as any).status = 403;
        (err as any).errorCode = 'ACCOUNT_PENDING';
        throw err;
      }
      const err = new Error('Account is inactive');
      (err as any).status = 403;
      (err as any).errorCode = 'ACCOUNT_INACTIVE';
      throw err;
    }

    // Invalidate the OTP on success (mark as consumed).
    user.otp_code = undefined as any;
    user.otp_expires = undefined as any;
    (user as any).otp_attempts = 0;
    await repo.save(user);

    return this.genToken(user);
  };

  // register a new owner or return existing user OTP info
  public registerOwner = async (fullname: string, mobile: string) => {
    const repo = dataSource.getRepository(User);
    const existing = await repo.findOneBy({ mobile });
    if (existing) {
      const err = new Error('Phone number already registered');
      (err as any).status = 400;
      (err as any).errorCode = 'ADMIN_EXISTS';
      throw err;
    }

    const user = new User();
    user.fullname = fullname;
    user.mobile = mobile;
    user.role = 'owner';
    user.status = 'PENDING';
    await user.save();

    // send OTP to verify before showing pending message (force bypass status check)
    await this.sendOtp(mobile, true);
    return { message: 'Registration successful, pending review' };
  };

  private genToken = (user: User): { token: string; expiresAt: string; user: any } => {
    const expires = moment().utc().add({ minutes: 60 * 24 * 7 }).unix();
    const token = jwt.encode(
      {
        exp: expires,
        user: user.id,
      },
      process.env.JWT_SECRET as string,
    );

    return {
      token: `${token}`,
      expiresAt: moment.unix(expires).utc().toISOString(),
      user: {
        id: user.id,
        mobile: user.mobile,
        role: user.role,
        name: user.fullname,
        // add other user fields if needed
      }
    };
  };
}

export default new Auth();
