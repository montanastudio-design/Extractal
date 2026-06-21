import { Test, TestingModule } from '@nestjs/testing';
import { PosSessionStatus } from '@prisma/client';
import { PosSessionsController } from './pos-sessions.controller';
import { PosSessionsService } from './pos-sessions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { OpenPosSessionDto } from './dto/open-pos-session.dto';
import { ClosePosSessionDto } from './dto/close-pos-session.dto';
import { QueryPosSessionDto } from './dto/query-pos-session.dto';

const MOCK_USER_ID    = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const MOCK_SESSION_ID = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
const MOCK_REGISTER_ID = 'c3d4e5f6-a7b8-9012-cdef-123456789012';

const mockService: Partial<Record<keyof PosSessionsService, jest.Mock>> = {
  findAll:           jest.fn(),
  findById:          jest.fn(),
  findOpenByRegister: jest.fn(),
  openSession:       jest.fn(),
  closeSession:      jest.fn(),
  forceClose:        jest.fn(),
};

const mockSession = (status: PosSessionStatus = PosSessionStatus.OPEN) => ({
  id:             MOCK_SESSION_ID,
  sessionNumber:  'SESS-000001',
  cashRegisterId: MOCK_REGISTER_ID,
  userId:         MOCK_USER_ID,
  status,
  openedAt:       new Date(),
  closedAt:       status !== PosSessionStatus.OPEN ? new Date() : null,
  openingFloat:   500.00,
  closingFloat:   status !== PosSessionStatus.OPEN ? 720.50 : null,
  notes:          null,
  createdAt:      new Date(),
  updatedAt:      new Date(),
  cashRegister: {
    id:   MOCK_REGISTER_ID,
    code: 'CR-001',
    name: 'Register 1',
  },
});

const mockCloseResult = (status: PosSessionStatus) => ({
  session: mockSession(status),
  reconciliation: {
    openingFloat: 500.00,
    expectedCash: 600.00,
    actualCash:   720.50,
    overage:      120.50,
    shortage:     0,
  },
});

describe('PosSessionsController', () => {
  let controller: PosSessionsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PosSessionsController],
      providers: [{ provide: PosSessionsService, useValue: mockService }],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .compile();

    controller = module.get<PosSessionsController>(PosSessionsController);
    jest.clearAllMocks();
  });

  // ─── GET /pos-sessions ───────────────────────────────────────

  describe('findAll()', () => {
    it('delegates to service.findAll and returns the result', async () => {
      const query: QueryPosSessionDto = { status: PosSessionStatus.OPEN, page: 1, limit: 20 };
      const expected = { data: [mockSession()], total: 1, page: 1, limit: 20 };
      (mockService.findAll as jest.Mock).mockResolvedValue(expected);

      const result = await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledTimes(1);
      expect(mockService.findAll).toHaveBeenCalledWith(query);
      expect(result).toBe(expected);
    });

    it('passes empty query through to service unchanged', async () => {
      const query: QueryPosSessionDto = {};
      const expected = { data: [], total: 0, page: 1, limit: 20 };
      (mockService.findAll as jest.Mock).mockResolvedValue(expected);

      await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledWith(query);
    });
  });

  // ─── GET /pos-sessions/:id ───────────────────────────────────

  describe('findOne()', () => {
    it('delegates to service.findById with the session ID and returns the result', async () => {
      const expected = mockSession();
      (mockService.findById as jest.Mock).mockResolvedValue(expected);

      const result = await controller.findOne(MOCK_SESSION_ID);

      expect(mockService.findById).toHaveBeenCalledTimes(1);
      expect(mockService.findById).toHaveBeenCalledWith(MOCK_SESSION_ID);
      expect(result).toBe(expected);
    });

    it('propagates NotFoundException from the service', async () => {
      (mockService.findById as jest.Mock).mockRejectedValue(
        new Error('PosSession not found'),
      );

      await expect(controller.findOne(MOCK_SESSION_ID)).rejects.toThrow('PosSession not found');
    });
  });

  // ─── POST /pos-sessions ──────────────────────────────────────

  describe('open()', () => {
    it('delegates to service.openSession with dto and userId from @CurrentUser', async () => {
      const dto: OpenPosSessionDto = {
        cashRegisterId: MOCK_REGISTER_ID,
        openingFloat:   500.00,
      };
      const expected = mockSession(PosSessionStatus.OPEN);
      (mockService.openSession as jest.Mock).mockResolvedValue(expected);

      const result = await controller.open(dto, MOCK_USER_ID);

      expect(mockService.openSession).toHaveBeenCalledTimes(1);
      expect(mockService.openSession).toHaveBeenCalledWith(dto, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates NotFoundException when register does not exist', async () => {
      const dto: OpenPosSessionDto = { cashRegisterId: MOCK_REGISTER_ID, openingFloat: 500 };
      (mockService.openSession as jest.Mock).mockRejectedValue(
        new Error('CashRegister not found'),
      );

      await expect(controller.open(dto, MOCK_USER_ID)).rejects.toThrow('CashRegister not found');
    });

    it('propagates ConflictException when register already has an OPEN session', async () => {
      const dto: OpenPosSessionDto = { cashRegisterId: MOCK_REGISTER_ID, openingFloat: 500 };
      (mockService.openSession as jest.Mock).mockRejectedValue(
        new Error('Cash register already has an OPEN session'),
      );

      await expect(controller.open(dto, MOCK_USER_ID)).rejects.toThrow(
        'Cash register already has an OPEN session',
      );
    });
  });

  // ─── POST /pos-sessions/:id/close ───────────────────────────

  describe('close()', () => {
    it('delegates to service.closeSession with id, dto, and userId', async () => {
      const dto: ClosePosSessionDto = { closingFloat: 720.50 };
      const expected = mockCloseResult(PosSessionStatus.CLOSED);
      (mockService.closeSession as jest.Mock).mockResolvedValue(expected);

      const result = await controller.close(MOCK_SESSION_ID, dto, MOCK_USER_ID);

      expect(mockService.closeSession).toHaveBeenCalledTimes(1);
      expect(mockService.closeSession).toHaveBeenCalledWith(MOCK_SESSION_ID, dto, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException when session is not OPEN', async () => {
      const dto: ClosePosSessionDto = { closingFloat: 720.50 };
      (mockService.closeSession as jest.Mock).mockRejectedValue(
        new Error('Only OPEN sessions can be closed (current: CLOSED)'),
      );

      await expect(controller.close(MOCK_SESSION_ID, dto, MOCK_USER_ID)).rejects.toThrow(
        'Only OPEN sessions can be closed',
      );
    });
  });

  // ─── POST /pos-sessions/:id/force-close ─────────────────────

  describe('forceClose()', () => {
    it('delegates to service.forceClose with id, dto, and userId', async () => {
      const dto: ClosePosSessionDto = { closingFloat: 720.50 };
      const expected = mockCloseResult(PosSessionStatus.FORCED_CLOSE);
      (mockService.forceClose as jest.Mock).mockResolvedValue(expected);

      const result = await controller.forceClose(MOCK_SESSION_ID, dto, MOCK_USER_ID);

      expect(mockService.forceClose).toHaveBeenCalledTimes(1);
      expect(mockService.forceClose).toHaveBeenCalledWith(MOCK_SESSION_ID, dto, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException when session is not OPEN', async () => {
      const dto: ClosePosSessionDto = { closingFloat: 720.50 };
      (mockService.forceClose as jest.Mock).mockRejectedValue(
        new Error('Only OPEN sessions can be force-closed (current: FORCED_CLOSE)'),
      );

      await expect(controller.forceClose(MOCK_SESSION_ID, dto, MOCK_USER_ID)).rejects.toThrow(
        'Only OPEN sessions can be force-closed',
      );
    });
  });
});
