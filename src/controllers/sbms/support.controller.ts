import { Request, Response, NextFunction } from 'express';
import * as SupportService from '../../services/sbms/support.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const SupportController = {
  async createIssue(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.createIssue(viewer(req), {
          bookingId: b.booking_id,
          type: b.type,
          title: b.title,
          description: b.description,
          priority: b.priority,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listIssues(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.listIssues(viewer(req), {
          status: str(req.query.status),
          limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
          cursor: str(req.query.cursor),
        }),
      );
    } catch (err) { return next(err); }
  },

  async getIssue(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.getIssue(String(req.params.issueId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async updateIssue(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.updateIssue(String(req.params.issueId), viewer(req), {
          status: b.status,
          priority: b.priority,
          assignedTo: b.assigned_to,
          dueAt: b.due_at,
        }),
      );
    } catch (err) { return next(err); }
  },

  async listMessages(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.listIssueMessages(String(req.params.issueId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async postMessage(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.postIssueMessage(String(req.params.issueId), viewer(req), {
          content: req.body.content,
          visibility: req.body.visibility,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateMessage(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.updateIssueMessage(
          String(req.params.issueId),
          String(req.params.messageId),
          viewer(req),
          req.body.content,
        ),
      );
    } catch (err) { return next(err); }
  },

  async deleteMessage(req: Request, res: Response, next: NextFunction) {
    try {
      await SupportService.deleteIssueMessage(
        String(req.params.issueId),
        String(req.params.messageId),
        viewer(req),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async resolve(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.resolveIssue(String(req.params.issueId), viewer(req), {
          outcome: req.body.outcome,
          note: req.body.note,
          refundAmountMinor: req.body.refund_amount_minor,
        }),
      );
    } catch (err) { return next(err); }
  },

  async close(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.closeIssue(String(req.params.issueId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async reopen(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.reopenIssue(String(req.params.issueId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async sla(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.getIssueSla(String(req.params.issueId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async listKb(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.listKbArticles(str(req.query.q), str(req.query.category_id)),
      );
    } catch (err) { return next(err); }
  },

  async getKb(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.getKbArticle(String(req.params.slug)),
      );
    } catch (err) { return next(err); }
  },

  async myReviews(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await SupportService.listMyReviews(viewer(req)));
    } catch (err) { return next(err); }
  },

  async receivedReviews(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await SupportService.listReceivedReviews(viewer(req)));
    } catch (err) { return next(err); }
  },

  async reportReview(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.reportReview(String(req.params.reviewId), viewer(req), {
          reason: req.body.reason,
          details: req.body.details,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listSurveys(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await SupportService.listAvailableSurveys(viewer(req)));
    } catch (err) { return next(err); }
  },

  async mySurveys(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await SupportService.listMySurveys(viewer(req)));
    } catch (err) { return next(err); }
  },

  async respond(req: Request, res: Response, next: NextFunction) {
    try {
      const answers = (req.body.answers as Array<Record<string, unknown>>).map((answer) => ({
        questionId: String(answer.question_id),
        text: answer.text as string | undefined,
        rating: answer.rating as number | undefined,
      }));
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.submitSurveyResponse(
          String(req.params.surveyId),
          viewer(req),
          answers,
        ),
        201,
      );
    } catch (err) { return next(err); }
  },

  async createSurvey(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.createSurvey(viewer(req), {
          title: req.body.title,
          triggerType: req.body.trigger_type,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async getSurvey(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.getSurvey(String(req.params.surveyId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async updateSurvey(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.updateSurvey(String(req.params.surveyId), viewer(req), {
          title: req.body.title,
          status: req.body.status,
        }),
      );
    } catch (err) { return next(err); }
  },

  async addQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.addSurveyQuestion(String(req.params.surveyId), viewer(req), {
          prompt: req.body.prompt,
          inputType: req.body.input_type,
          options: req.body.options,
          sortOrder: req.body.sort_order,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.updateSurveyQuestion(
          String(req.params.surveyId),
          String(req.params.questionId),
          viewer(req),
          {
            prompt: req.body.prompt,
            inputType: req.body.input_type,
            options: req.body.options,
            sortOrder: req.body.sort_order,
          },
        ),
      );
    } catch (err) { return next(err); }
  },

  async deleteQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      await SupportService.deleteSurveyQuestion(
        String(req.params.surveyId),
        String(req.params.questionId),
        viewer(req),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async results(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await SupportService.getSurveyResults(String(req.params.surveyId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },
};

export default SupportController;
