import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CategoryModel } from '../DB/models/category.model.js';
import { CloudinaryService } from '../common/services/cloudinary.js';
import { InjectModel } from '@nestjs/mongoose';
import { Category, HCategoryDocument } from '../DB/models/category.model.js';
import { Model, Types } from 'mongoose';

@Injectable()
export class CategoryService {
  constructor(
    @InjectModel(Category.name)
    private readonly _CategoryModel: Model<HCategoryDocument>,
    private readonly _cloudinaryService: CloudinaryService,
  ) {}
  async create(
    userId: Types.ObjectId,
    createCategoryDto: CreateCategoryDto,
    file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Image category required');

    const uploadImage = await this._cloudinaryService.uploadImage(
      file.buffer,
      'ecommerce/categories',
    );

    const createCategory = await this._CategoryModel.create({
      ...createCategoryDto,
      logo: uploadImage,
      createdBy: userId,
    });

    return createCategory;
  }

  async findAll(page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;

    const [categories, total] = await Promise.all([
      this._CategoryModel
        .find()
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),

      this._CategoryModel.countDocuments().exec(),
    ]);

    return {
      data: categories,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID');
    }

    const category = await this._CategoryModel.findById(id);

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  async update(
    id: string,
    updateCategoryDto: UpdateCategoryDto,
    file?: Express.Multer.File,
  ) {
    const category = await this._CategoryModel.findById(id);

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    // Update image if new image exists
    if (file) {
      const newImage = await this._cloudinaryService.replaceImage(
        file.buffer,
        category.logo?.public_id,
        'ecommerce/categories',
      );

      category.logo = newImage;
    }

    // Update text fields
    Object.assign(category, updateCategoryDto);

    await category.save();

    return category;
  }

  async remove(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID');
    }

    const category = await this._CategoryModel.findById(id);

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    await this._CategoryModel.findByIdAndDelete(id);

    if (category.logo?.public_id) {
      await this._cloudinaryService.deleteImage(category.logo.public_id);
    }

    return category;
  }
}
