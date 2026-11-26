import { MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { GenderEnum, RoleEnum } from '../../common/enums/user.enum.js';
import { HydratedDocument, Types } from 'mongoose';
import { hash } from '../../common/security/hash.js';
import { Image, imageSchema } from '../../common/schemas/image.schema.js';
import { AuthProviderEnum } from '../../common/enums/auth-provider.enum.js';

@Schema({ _id: false })
export class RefreshSession {
  @Prop({ type: String, required: true })
  sessionId: string;

  @Prop({ type: String, required: true })
  tokenHash: string;

  @Prop({
    type: String,
    trim: true,
    maxlength: 512,
  })
  userAgent?: string;

  @Prop({
    type: String,
    trim: true,
    maxlength: 45,
  })
  ipAddress?: string;

  @Prop({ type: Date, required: true })
  createdAt: Date;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: Date.now })
  lastUsedAt: Date;
}

export const refreshSessionSchema =
  SchemaFactory.createForClass(RefreshSession);

@Schema({
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class User {
  @Prop({
    type: String,
    required: true,
    minLength: 2,
    maxLength: 20,
    trim: true,
  })
  firstName: string;

  @Prop({
    type: String,
    required: true,
    minLength: 2,
    maxLength: 20,
    trim: true,
  })
  lastName: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  })
  email: string;

  @Prop({ type: Date })
  confirmEmail: Date;

  @Prop({ type: String })
  confirmEmailOTP?: string;

  @Prop({ type: Date })
  OTPExpiresAt?: Date;
  @Prop({
    type: String,
    enum: Object.values(AuthProviderEnum),
    default: AuthProviderEnum.SYSTEM,
    required: true,
  })
  provider: AuthProviderEnum;

  @Prop({
    type: String,
    trim: true,
    required: function (this: User) {
      return this.provider === AuthProviderEnum.SYSTEM;
    },
  })
  password?: string;

  @Prop({
    type: String,
    enum: {
      values: Object.values(GenderEnum),
      message: '{VALUE} Gender is not valid',
    },
    default: GenderEnum.MALE,
  })
  gender: string;

  @Prop({
    type: String,
    enum: {
      values: Object.values(RoleEnum),
      message: '{VALUE} Role is not valid',
    },
    default: RoleEnum.USER,
  })
  role: string;

  @Prop({ type: imageSchema })
  profilePic?: Image;

  @Prop({ type: String })
  googleProfilePic?: string;

  @Prop({ type: imageSchema })
  coverPic?: Image;

  // Refresh Token Sessions
  @Prop({
    type: [refreshSessionSchema],
    default: [],
  })
  sessions: RefreshSession[];
  @Prop({
    type: String,
    unique: true,
    sparse: true,
  })
  googleId?: string;

  // Password Reset
  @Prop({ type: String })
  passwordResetOTP?: string;

  @Prop({ type: Date })
  passwordResetOTPExpiresAt?: Date;
}

export const userSchema = SchemaFactory.createForClass(User);

userSchema.pre('save', async function () {
  if (this.isModified('password') && this.password) {
    this.password = await hash(this.password);
  }
});

userSchema
  .virtual('username')
  .get(function (this: any) {
    return `${this.firstName} ${this.lastName}`;
  })
  .set(function (this: any, value: string) {
    const [firstName, lastName] = value.split(' ');
    this.firstName = firstName;
    this.lastName = lastName;
  });

export type HUserDocument = HydratedDocument<User> & {
  _id: Types.ObjectId;
};
export const UserModel = MongooseModule.forFeature([
  { name: User.name, schema: userSchema },
]);
