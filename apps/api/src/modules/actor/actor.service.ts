import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service';

/**
 * İşlemi yapan kullanıcı.
 *
 * GEÇİCİ: Giriş sistemi (Faz 2) gelene kadar tüm kayıtlar giriş yapamayan
 * (pasif, parolasız) bir "Sistem" kullanıcısı adına yazılır. Faz 2'de bu
 * servis oturumdaki kullanıcıyı döndürecek; çağıran kodlar değişmeyecek.
 */
@Injectable()
export class ActorService {
  static readonly SYSTEM_EMAIL = 'sistem@kuzhan.local';
  private cachedId: string | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async currentUserId(): Promise<string> {
    if (this.cachedId) return this.cachedId;
    const user = await this.prisma.user.upsert({
      where: { email: ActorService.SYSTEM_EMAIL },
      update: {},
      create: {
        email: ActorService.SYSTEM_EMAIL,
        fullName: 'Sistem (giriş öncesi)',
        // Geçerli bir hash değil: bu hesapla asla giriş yapılamaz.
        passwordHash: '!',
        isActive: false,
        mustChangePassword: false,
      },
      select: { id: true },
    });
    this.cachedId = user.id;
    return user.id;
  }
}
