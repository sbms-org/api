import { Request, Response, NextFunction } from 'express';
import * as BrokerService from '../../services/sbms/broker.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const BrokerController = {
  async listRoster(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await BrokerService.listRoster(viewer(req)));
    } catch (err) { return next(err); }
  },

  async addRoster(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.addRoster(viewer(req), {
          providerId: req.body.provider_id,
          commissionBps: req.body.commission_bps,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateRoster(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.updateRoster(String(req.params.linkId), viewer(req), {
          commissionBps: req.body.commission_bps,
          status: req.body.status,
        }),
      );
    } catch (err) { return next(err); }
  },

  async removeRoster(req: Request, res: Response, next: NextFunction) {
    try {
      await BrokerService.removeRoster(String(req.params.linkId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async createRequest(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.createBrokerRequest(viewer(req), {
          brokerId: req.body.broker_id,
          categoryId: req.body.service_category_id,
          description: req.body.description,
          expiresAt: req.body.expires_at,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listRequests(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.listBrokerRequests(viewer(req), { status: str(req.query.status) }),
      );
    } catch (err) { return next(err); }
  },

  async getRequest(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.getBrokerRequest(String(req.params.requestId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async acceptRequest(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.acceptBrokerRequest(String(req.params.requestId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async declineRequest(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.declineBrokerRequest(String(req.params.requestId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async suggestions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.getBrokerSuggestions(String(req.params.requestId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async quote(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.createBrokerQuote(
          String(req.params.requestId),
          viewer(req),
          req.get('idempotency-key') ?? undefined,
          {
            serviceId: b.service_id,
            amountMinor: b.amount_minor,
            startsAt: b.starts_at,
            endsAt: b.ends_at,
            terms: b.terms,
            expiresAt: b.expires_at,
            priceVisibleToClient: b.price_visible_to_client,
          },
        ),
        201,
      );
    } catch (err) { return next(err); }
  },

  async commissions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await BrokerService.listBrokerCommissions(viewer(req)));
    } catch (err) { return next(err); }
  },

  async listJobs(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.listJobPosts({
          categoryId: str(req.query.category_id),
          status: str(req.query.status),
          limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
        }),
      );
    } catch (err) { return next(err); }
  },

  async createJob(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.createJobPost(viewer(req), {
          categoryId: b.category_id,
          title: b.title,
          description: b.description,
          budgetMinor: b.budget_minor,
          locationDescription: b.location_description,
          lat: b.lat,
          lng: b.lng,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async getJob(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.getJobPost(String(req.params.jobPostId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async updateJob(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.updateJobPost(String(req.params.jobPostId), viewer(req), {
          status: req.body.status,
          budgetMinor: req.body.budget_minor,
          description: req.body.description,
        }),
      );
    } catch (err) { return next(err); }
  },

  async apply(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.applyToJob(String(req.params.jobPostId), viewer(req), {
          coverMessage: req.body.cover_message,
          proposedPriceMinor: req.body.proposed_price_minor,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listApplications(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.listApplications(String(req.params.jobPostId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async updateApplication(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.updateApplication(String(req.params.applicationId), viewer(req), {
          status: req.body.status,
        }),
      );
    } catch (err) { return next(err); }
  },

  async createAgreement(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.createAgreement(String(req.params.applicationId), viewer(req), {
          agreedPriceMinor: req.body.agreed_price_minor,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async getAgreement(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.getAgreement(String(req.params.agreementId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async signAgreement(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BrokerService.signAgreement(String(req.params.agreementId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },
};

export default BrokerController;
