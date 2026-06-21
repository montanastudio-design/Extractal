import { Test, TestingModule } from '@nestjs/testing';
import { PaymentMethod, PaymentStatus } from '@prisma/client';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { QueryPaymentDto } from './dto/query-payment.dto';

const MOCK_USER_ID    = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const MOCK_PAYMENT_ID = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
const MOCK_SALE_ID    = 'c3d4e5f6-a7b8-9012-cdef-123456789012';

const mockService: Partial<Record<keyof PaymentsService, jest.Mock>> = {
  findAll:       jest.fn(),
  findById:      jest.fn(),
  createPayment: jest.fn(),
  processPayment: jest.fn(),
  failPayment:   jest.fn(),
};

const mockPayment = (status: PaymentStatus = PaymentStatus.PENDING) => ({
  id:            MOCK_PAYMENT_ID,
  saleId:        MOCK_SALE_ID,
  paymentMethod: PaymentMethod.CASH,
  amount:        150.00,
  status,
  processedAt:   status === PaymentStatus.COMPLETED ? new Date() : null,
  reference:     null,
  notes:         null,
  posSessionId:  null,
  createdAt:     new Date(),
  updatedAt:     new Date(),
});

describe('PaymentsController', () => {
  let controller: PaymentsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [{ provide: PaymentsService, useValue: mockService }],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .compile();

    controller = module.get<PaymentsController>(PaymentsController);
    jest.clearAllMocks();
  });

  // ─── GET /payments ────────────────────────────────────────────

  describe('findAll()', () => {
    it('delegates to service.findAll and returns the result', async () => {
      const query: QueryPaymentDto = { status: PaymentStatus.PENDING, page: 1, limit: 20 };
      const expected = { data: [mockPayment()], total: 1, page: 1, limit: 20 };
      (mockService.findAll as jest.Mock).mockResolvedValue(expected);

      const result = await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledTimes(1);
      expect(mockService.findAll).toHaveBeenCalledWith(query);
      expect(result).toBe(expected);
    });

    it('passes empty query through to the service unchanged', async () => {
      const query: QueryPaymentDto = {};
      const expected = { data: [], total: 0, page: 1, limit: 20 };
      (mockService.findAll as jest.Mock).mockResolvedValue(expected);

      await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledWith(query);
    });
  });

  // ─── GET /payments/:id ────────────────────────────────────────

  describe('findOne()', () => {
    it('delegates to service.findById with the payment ID and returns the result', async () => {
      const expected = mockPayment();
      (mockService.findById as jest.Mock).mockResolvedValue(expected);

      const result = await controller.findOne(MOCK_PAYMENT_ID);

      expect(mockService.findById).toHaveBeenCalledTimes(1);
      expect(mockService.findById).toHaveBeenCalledWith(MOCK_PAYMENT_ID);
      expect(result).toBe(expected);
    });

    it('propagates NotFoundException from the service', async () => {
      (mockService.findById as jest.Mock).mockRejectedValue(new Error('Payment not found'));

      await expect(controller.findOne(MOCK_PAYMENT_ID)).rejects.toThrow('Payment not found');
    });
  });

  // ─── POST /payments ───────────────────────────────────────────

  describe('create()', () => {
    it('delegates to service.createPayment with dto fields and CurrentUser userId', async () => {
      const dto: CreatePaymentDto = {
        saleId:        MOCK_SALE_ID,
        paymentMethod: PaymentMethod.CASH,
        amount:        150.00,
      };
      const expected = mockPayment(PaymentStatus.PENDING);
      (mockService.createPayment as jest.Mock).mockResolvedValue(expected);

      const result = await controller.create(dto, MOCK_USER_ID);

      expect(mockService.createPayment).toHaveBeenCalledTimes(1);
      expect(mockService.createPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          saleId:        dto.saleId,
          paymentMethod: dto.paymentMethod,
          amount:        dto.amount,
        }),
        MOCK_USER_ID,
      );
      expect(result).toBe(expected);
    });

    it('passes optional fields (posSessionId, reference, notes) through to the service', async () => {
      const dto: CreatePaymentDto = {
        saleId:        MOCK_SALE_ID,
        paymentMethod: PaymentMethod.CARD,
        amount:        75.00,
        posSessionId:  'sess-uuid-0001',
        reference:     'AUTH-123456',
        notes:         'Split payment — card portion',
      };
      (mockService.createPayment as jest.Mock).mockResolvedValue(mockPayment());

      await controller.create(dto, MOCK_USER_ID);

      expect(mockService.createPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          posSessionId: dto.posSessionId,
          reference:    dto.reference,
          notes:        dto.notes,
        }),
        MOCK_USER_ID,
      );
    });

    it('propagates ValidationException when sale is not CONFIRMED', async () => {
      const dto: CreatePaymentDto = {
        saleId:        MOCK_SALE_ID,
        paymentMethod: PaymentMethod.CASH,
        amount:        150.00,
      };
      (mockService.createPayment as jest.Mock).mockRejectedValue(
        new Error('Payments can only be created for CONFIRMED sales (current: DRAFT)'),
      );

      await expect(controller.create(dto, MOCK_USER_ID)).rejects.toThrow(
        'Payments can only be created for CONFIRMED sales',
      );
    });
  });

  // ─── POST /payments/:id/process ───────────────────────────────

  describe('process()', () => {
    it('delegates to service.processPayment with payment ID and userId', async () => {
      const expected = mockPayment(PaymentStatus.COMPLETED);
      (mockService.processPayment as jest.Mock).mockResolvedValue(expected);

      const result = await controller.process(MOCK_PAYMENT_ID, MOCK_USER_ID);

      expect(mockService.processPayment).toHaveBeenCalledTimes(1);
      expect(mockService.processPayment).toHaveBeenCalledWith(MOCK_PAYMENT_ID, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException when payment is not PENDING', async () => {
      (mockService.processPayment as jest.Mock).mockRejectedValue(
        new Error('Only PENDING payments can be processed (current: COMPLETED)'),
      );

      await expect(controller.process(MOCK_PAYMENT_ID, MOCK_USER_ID)).rejects.toThrow(
        'Only PENDING payments can be processed',
      );
    });
  });

  // ─── POST /payments/:id/fail ──────────────────────────────────

  describe('fail()', () => {
    it('delegates to service.failPayment with payment ID and userId', async () => {
      const expected = mockPayment(PaymentStatus.FAILED);
      (mockService.failPayment as jest.Mock).mockResolvedValue(expected);

      const result = await controller.fail(MOCK_PAYMENT_ID, MOCK_USER_ID);

      expect(mockService.failPayment).toHaveBeenCalledTimes(1);
      expect(mockService.failPayment).toHaveBeenCalledWith(MOCK_PAYMENT_ID, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException when payment is not PENDING', async () => {
      (mockService.failPayment as jest.Mock).mockRejectedValue(
        new Error('Only PENDING payments can be failed (current: COMPLETED)'),
      );

      await expect(controller.fail(MOCK_PAYMENT_ID, MOCK_USER_ID)).rejects.toThrow(
        'Only PENDING payments can be failed',
      );
    });
  });
});
