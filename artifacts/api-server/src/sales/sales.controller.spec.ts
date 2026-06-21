import { Test, TestingModule } from '@nestjs/testing';
import { SaleStatus } from '@prisma/client';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateSaleDto } from './dto/create-sale.dto';
import { QuerySaleDto } from './dto/query-sale.dto';
import { AddSaleItemDto } from './dto/add-sale-item.dto';

const MOCK_USER_ID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const MOCK_SALE_ID = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
const MOCK_ITEM_ID = 'c3d4e5f6-a7b8-9012-cdef-123456789012';

const mockService: Partial<Record<keyof SalesService, jest.Mock>> = {
  findAll:            jest.fn(),
  findById:           jest.fn(),
  createDraftSale:    jest.fn(),
  addItemToDraft:     jest.fn(),
  removeItemFromDraft: jest.fn(),
  confirmSale:        jest.fn(),
  completeSale:       jest.fn(),
  cancelSale:         jest.fn(),
};

const mockSale = (status: SaleStatus = SaleStatus.DRAFT) => ({
  id: MOCK_SALE_ID,
  saleNumber: 'SALE-000001',
  status,
  subtotal: 0,
  taxAmount: 0,
  discountAmount: 0,
  totalAmount: 0,
  items: [],
  payments: [],
});

describe('SalesController', () => {
  let controller: SalesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SalesController],
      providers: [{ provide: SalesService, useValue: mockService }],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .compile();

    controller = module.get<SalesController>(SalesController);
    jest.clearAllMocks();
  });

  // ─── GET /sales ──────────────────────────────────────────────

  describe('findAll()', () => {
    it('delegates to service.findAll and returns the result', async () => {
      const query: QuerySaleDto = { status: SaleStatus.DRAFT, page: 1, limit: 20 };
      const expected = { data: [mockSale()], total: 1, page: 1, limit: 20 };
      (mockService.findAll as jest.Mock).mockResolvedValue(expected);

      const result = await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledTimes(1);
      expect(mockService.findAll).toHaveBeenCalledWith(query);
      expect(result).toBe(expected);
    });

    it('passes empty query params through to the service', async () => {
      const query: QuerySaleDto = {};
      const expected = { data: [], total: 0, page: 1, limit: 20 };
      (mockService.findAll as jest.Mock).mockResolvedValue(expected);

      await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledWith(query);
    });
  });

  // ─── GET /sales/:id ──────────────────────────────────────────

  describe('findOne()', () => {
    it('delegates to service.findById with the sale ID and returns the result', async () => {
      const expected = mockSale();
      (mockService.findById as jest.Mock).mockResolvedValue(expected);

      const result = await controller.findOne(MOCK_SALE_ID);

      expect(mockService.findById).toHaveBeenCalledTimes(1);
      expect(mockService.findById).toHaveBeenCalledWith(MOCK_SALE_ID);
      expect(result).toBe(expected);
    });

    it('propagates NotFoundException from the service', async () => {
      (mockService.findById as jest.Mock).mockRejectedValue(new Error('Sale not found'));

      await expect(controller.findOne(MOCK_SALE_ID)).rejects.toThrow('Sale not found');
    });
  });

  // ─── POST /sales ─────────────────────────────────────────────

  describe('create()', () => {
    it('maps CurrentUser id to data.userId and passes it as the audit userId', async () => {
      const dto: CreateSaleDto = {
        unitId:           'unit-uuid-0001',
        sourceLocationId: 'loc-uuid-0001',
      };
      const expected = mockSale(SaleStatus.DRAFT);
      (mockService.createDraftSale as jest.Mock).mockResolvedValue(expected);

      const result = await controller.create(dto, MOCK_USER_ID);

      expect(mockService.createDraftSale).toHaveBeenCalledTimes(1);
      expect(mockService.createDraftSale).toHaveBeenCalledWith(
        expect.objectContaining({
          unitId:           dto.unitId,
          sourceLocationId: dto.sourceLocationId,
          userId:           MOCK_USER_ID,
        }),
        MOCK_USER_ID,
      );
      expect(result).toBe(expected);
    });

    it('converts saleDate string to a Date object before calling the service', async () => {
      const dto: CreateSaleDto = {
        unitId:           'unit-uuid-0001',
        sourceLocationId: 'loc-uuid-0001',
        saleDate:         '2024-06-15T09:00:00Z',
      };
      (mockService.createDraftSale as jest.Mock).mockResolvedValue(mockSale());

      await controller.create(dto, MOCK_USER_ID);

      const [data] = (mockService.createDraftSale as jest.Mock).mock.calls[0];
      expect(data.saleDate).toBeInstanceOf(Date);
      expect((data.saleDate as Date).toISOString()).toBe('2024-06-15T09:00:00.000Z');
    });

    it('passes undefined for saleDate when not provided in dto', async () => {
      const dto: CreateSaleDto = {
        unitId:           'unit-uuid-0001',
        sourceLocationId: 'loc-uuid-0001',
      };
      (mockService.createDraftSale as jest.Mock).mockResolvedValue(mockSale());

      await controller.create(dto, MOCK_USER_ID);

      const [data] = (mockService.createDraftSale as jest.Mock).mock.calls[0];
      expect(data.saleDate).toBeUndefined();
    });

    it('passes optional fields (customerId, notes, etc.) when provided', async () => {
      const dto: CreateSaleDto = {
        unitId:           'unit-uuid-0001',
        sourceLocationId: 'loc-uuid-0001',
        customerId:       'cust-uuid-0001',
        notes:            'Test note',
        cashRegisterId:   'reg-uuid-0001',
        posSessionId:     'sess-uuid-0001',
      };
      (mockService.createDraftSale as jest.Mock).mockResolvedValue(mockSale());

      await controller.create(dto, MOCK_USER_ID);

      expect(mockService.createDraftSale).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId:     dto.customerId,
          notes:          dto.notes,
          cashRegisterId: dto.cashRegisterId,
          posSessionId:   dto.posSessionId,
        }),
        MOCK_USER_ID,
      );
    });
  });

  // ─── POST /sales/:id/items ────────────────────────────────────

  describe('addItem()', () => {
    it('delegates to service.addItemToDraft with saleId, dto, and userId', async () => {
      const dto: AddSaleItemDto = {
        variantId:  'var-uuid-0001',
        quantity:   2.5,
        unitPrice:  14.99,
        taxRate:    0.15,
      };
      const expected = { ...mockSale(), items: [dto] };
      (mockService.addItemToDraft as jest.Mock).mockResolvedValue(expected);

      const result = await controller.addItem(MOCK_SALE_ID, dto, MOCK_USER_ID);

      expect(mockService.addItemToDraft).toHaveBeenCalledTimes(1);
      expect(mockService.addItemToDraft).toHaveBeenCalledWith(MOCK_SALE_ID, dto, MOCK_USER_ID);
      expect(result).toBe(expected);
    });
  });

  // ─── DELETE /sales/:id/items/:itemId ──────────────────────────

  describe('removeItem()', () => {
    it('delegates to service.removeItemFromDraft with saleId, itemId, and userId', async () => {
      const expected = { ...mockSale(), items: [] };
      (mockService.removeItemFromDraft as jest.Mock).mockResolvedValue(expected);

      const result = await controller.removeItem(MOCK_SALE_ID, MOCK_ITEM_ID, MOCK_USER_ID);

      expect(mockService.removeItemFromDraft).toHaveBeenCalledTimes(1);
      expect(mockService.removeItemFromDraft).toHaveBeenCalledWith(MOCK_SALE_ID, MOCK_ITEM_ID, MOCK_USER_ID);
      expect(result).toBe(expected);
    });
  });

  // ─── POST /sales/:id/confirm ──────────────────────────────────

  describe('confirm()', () => {
    it('delegates to service.confirmSale with saleId and userId', async () => {
      const expected = mockSale(SaleStatus.CONFIRMED);
      (mockService.confirmSale as jest.Mock).mockResolvedValue(expected);

      const result = await controller.confirm(MOCK_SALE_ID, MOCK_USER_ID);

      expect(mockService.confirmSale).toHaveBeenCalledTimes(1);
      expect(mockService.confirmSale).toHaveBeenCalledWith(MOCK_SALE_ID, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException from the service', async () => {
      (mockService.confirmSale as jest.Mock).mockRejectedValue(
        new Error('Sale must be DRAFT to confirm'),
      );

      await expect(controller.confirm(MOCK_SALE_ID, MOCK_USER_ID)).rejects.toThrow(
        'Sale must be DRAFT to confirm',
      );
    });
  });

  // ─── POST /sales/:id/complete ─────────────────────────────────

  describe('complete()', () => {
    it('delegates to service.completeSale with saleId and userId', async () => {
      const expected = mockSale(SaleStatus.COMPLETED);
      (mockService.completeSale as jest.Mock).mockResolvedValue(expected);

      const result = await controller.complete(MOCK_SALE_ID, MOCK_USER_ID);

      expect(mockService.completeSale).toHaveBeenCalledTimes(1);
      expect(mockService.completeSale).toHaveBeenCalledWith(MOCK_SALE_ID, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException when payment is insufficient', async () => {
      (mockService.completeSale as jest.Mock).mockRejectedValue(
        new Error('Insufficient payment'),
      );

      await expect(controller.complete(MOCK_SALE_ID, MOCK_USER_ID)).rejects.toThrow(
        'Insufficient payment',
      );
    });
  });

  // ─── POST /sales/:id/cancel ───────────────────────────────────

  describe('cancel()', () => {
    it('delegates to service.cancelSale with saleId and userId', async () => {
      const expected = mockSale(SaleStatus.CANCELLED);
      (mockService.cancelSale as jest.Mock).mockResolvedValue(expected);

      const result = await controller.cancel(MOCK_SALE_ID, MOCK_USER_ID);

      expect(mockService.cancelSale).toHaveBeenCalledTimes(1);
      expect(mockService.cancelSale).toHaveBeenCalledWith(MOCK_SALE_ID, MOCK_USER_ID);
      expect(result).toBe(expected);
    });

    it('propagates ValidationException when cancellation is not permitted', async () => {
      (mockService.cancelSale as jest.Mock).mockRejectedValue(
        new Error('Cannot cancel a COMPLETED sale'),
      );

      await expect(controller.cancel(MOCK_SALE_ID, MOCK_USER_ID)).rejects.toThrow(
        'Cannot cancel a COMPLETED sale',
      );
    });
  });
});
