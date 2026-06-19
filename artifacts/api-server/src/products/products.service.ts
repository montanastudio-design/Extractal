import { Injectable } from '@nestjs/common';
import { ProductsRepository } from './products.repository';

/**
 * ProductsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class ProductsService {
  constructor(private readonly productsRepository: ProductsRepository) {}
}
