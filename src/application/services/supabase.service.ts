import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

// Roles tal como viven en la tabla public.profiles (ver /supabase/01_schema.sql)
export type RolSupabase = 'admin' | 'vendor' | 'customer' | 'mechanic' | 'courier';

/** Tienda aprobada por el administrador: es la unidad real del panel vendedor. */
export interface TiendaHabilitada {
  id: string;
  owner_id: string | null;
  name: string;
  address: string;
  city: string;
  status: string;
  /** Datos de transferencia que el vendedor cargó en Liquidaciones (migración 12). */
  bank_holder?: string | null;
  bank_alias?: string | null;
  bank_cbu?: string | null;
  bank_updated_at?: string | null;
  inventory_auto_save?: boolean;
  inventory_enabled?: boolean;
}

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client: SupabaseClient = createClient(
    environment.supabaseUrl,
    environment.supabaseAnonKey,
    { auth: { persistSession: true, autoRefreshToken: true } },
  );

  /**
   * Login con email + contraseña.
   * Devuelve el rol REAL (desde public.profiles) + los datos del usuario para la sesión.
   */
  async iniciarSesion(email: string, password: string): Promise<{ rol: RolSupabase; id: string; email: string; nombre: string }> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const { data: perfil, error: errPerfil } = await this.client
      .from('profiles')
      .select('role, full_name')
      .eq('id', data.user!.id)
      .single();
    if (errPerfil) throw errPerfil;
    return {
      rol: (perfil?.role ?? 'customer') as RolSupabase,
      id: data.user!.id,
      email: data.user!.email ?? email,
      nombre: perfil?.full_name ?? email,
    };
  }

  /**
   * Registro de comprador. El trigger handle_new_user de la base crea el
   * perfil con rol 'comprador' a partir del metadata.
   * Si el proyecto exige confirmar email, devuelve `necesita_confirmar: true`
   * y no hay sesión activa hasta que el usuario confirme.
   */
  async registrarComprador(email: string, password: string, nombreCompleto: string): Promise<{ necesitaConfirmar: boolean }> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: { data: { full_name: nombreCompleto, role: 'customer' } },
    });
    if (error) throw error;
    return { necesitaConfirmar: !data.session };
  }

  async cerrarSesion(): Promise<void> {
    await this.client.auth.signOut();
  }

  private readonly adminDemoEmail = 'sebastianmarcoscontreras@gmail.com';

  /** Envía un PIN (OTP) al correo del administrador autorizado. */
  async enviarPinAdmin(email: string): Promise<void> {
    const limpio = email.trim().toLowerCase();
    if (limpio !== this.adminDemoEmail) {
      throw new Error('Solo el administrador del sistema tiene permiso para acceder a las demos.');
    }
    const { error } = await this.client.auth.signInWithOtp({
      email: limpio,
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
  }

  /** Verifica el PIN enviado por correo y confirma que sea el administrador autorizado. */
  async verificarPinAdmin(email: string, pin: string): Promise<{ rol: RolSupabase; id: string; email: string; nombre: string }> {
    const limpio = email.trim().toLowerCase();
    if (limpio !== this.adminDemoEmail) {
      throw new Error('Solo el administrador del sistema tiene permiso para ver las demos.');
    }
    const { data, error } = await this.client.auth.verifyOtp({
      email: limpio,
      token: pin.trim(),
      type: 'email',
    });
    if (error) throw error;

    const { data: perfil } = await this.client
      .from('profiles')
      .select('role, full_name')
      .eq('id', data.user!.id)
      .maybeSingle();

    return {
      rol: 'admin',
      id: data.user!.id,
      email: data.user!.email ?? limpio,
      nombre: perfil?.full_name ?? 'Administrador',
    };
  }

  /** Usuario autenticado actual (null si se entró con un acceso demo sin login). */
  async usuarioActual(): Promise<{ id: string; email: string } | null> {
    const { data } = await this.client.auth.getUser();
    const user = data.user;
    return user ? { id: user.id, email: user.email ?? '' } : null;
  }

  /** Tiendas habilitadas (status approved) que pueden operar en el mostrador. */
  async tiendasAprobadas(): Promise<TiendaHabilitada[]> {
    // Primero pide también los datos de transferencia (migración 12); si la
    // columna todavía no existe en la base, vuelve a pedir sin ellas para que
    // el mostrador siga operando.
    const conBanco = await this.client
      .from('stores')
      .select('id, owner_id, name, address, city, status, bank_holder, bank_alias, bank_cbu, bank_updated_at, inventory_auto_save, inventory_enabled')
      .eq('status', 'approved')
      .order('name');
    if (!conBanco.error) return (conBanco.data ?? []) as TiendaHabilitada[];

    const conStock = await this.client
      .from('stores')
      .select('id, owner_id, name, address, city, status, inventory_enabled')
      .eq('status', 'approved')
      .order('name');
    if (!conStock.error) return (conStock.data ?? []) as TiendaHabilitada[];

    const sinAccesoStock = await this.client
      .from('stores')
      .select('id, owner_id, name, address, city, status, bank_holder, bank_alias, bank_cbu, bank_updated_at, inventory_auto_save')
      .eq('status', 'approved')
      .order('name');
    if (!sinAccesoStock.error) return (sinAccesoStock.data ?? []) as TiendaHabilitada[];

    const soloBanco = await this.client
      .from('stores')
      .select('id, owner_id, name, address, city, status, bank_holder, bank_alias, bank_cbu, bank_updated_at')
      .eq('status', 'approved')
      .order('name');
    if (!soloBanco.error) return (soloBanco.data ?? []) as TiendaHabilitada[];

    const base = await this.client
      .from('stores')
      .select('id, owner_id, name, address, city, status')
      .eq('status', 'approved')
      .order('name');
    if (base.error) throw base.error;
    return (base.data ?? []) as TiendaHabilitada[];
  }

  /** ¿Hay sesión de Supabase activa? (persistida en localStorage) */
  async sesionActiva(): Promise<boolean> {
    const { data } = await this.client.auth.getSession();
    return !!data.session;
  }

  /**
   * Suscripción Realtime a cambios en tablas públicas de Supabase (#63).
   * Agrupa ráfagas de cambios (350 ms) y devuelve la función de limpieza para ngOnDestroy.
   */
  suscribirTablas(canal: string, tablas: string[], onCambio: () => void): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const disparar = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => onCambio(), 350);
    };

    const ch = this.client.channel(canal);
    for (const table of tablas) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, disparar);
    }
    ch.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void this.client.removeChannel(ch);
    };
  }
}
