export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          apply_block_message: string | null
          apply_blocked: boolean
          apply_form_notices: NonNullable<Json>
          bath_unit_price: number
          category_fees: NonNullable<Json>
          created_at: string
          dashboard_section_order: string[]
          lodging_manual_order: boolean
          mobile_intake_default: string
          nav_menu_hidden: string[]
          nav_menu_order: string[]
          ocr_enabled: boolean
          pre_reg_fee: number
          season_id: string
          segue_fee_enabled: boolean
          segue_member_fee: number
          settings_card_order: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          apply_block_message?: string | null
          apply_blocked?: boolean
          apply_form_notices?: NonNullable<Json>
          bath_unit_price?: number
          category_fees?: NonNullable<Json>
          created_at?: string
          dashboard_section_order?: string[]
          lodging_manual_order?: boolean
          mobile_intake_default?: string
          nav_menu_hidden?: string[]
          nav_menu_order?: string[]
          ocr_enabled?: boolean
          pre_reg_fee?: number
          season_id: string
          segue_fee_enabled?: boolean
          segue_member_fee?: number
          settings_card_order?: NonNullable<Json>
        }
        Update: {
          apply_block_message?: string | null
          apply_blocked?: boolean
          apply_form_notices?: NonNullable<Json>
          bath_unit_price?: number
          category_fees?: NonNullable<Json>
          created_at?: string
          dashboard_section_order?: string[]
          lodging_manual_order?: boolean
          mobile_intake_default?: string
          nav_menu_hidden?: string[]
          nav_menu_order?: string[]
          ocr_enabled?: boolean
          pre_reg_fee?: number
          season_id?: string
          segue_fee_enabled?: boolean
          segue_member_fee?: number
          settings_card_order?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: true
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_config: {
        Row: {
          admin_password_hash: string
          id: number
          staff_password_hash: string | null
          updated_at: string
          user_password_hash: string
        }
        ComputedFields: never
        Insert: {
          admin_password_hash: string
          id?: number
          staff_password_hash?: string | null
          updated_at?: string
          user_password_hash: string
        }
        Update: {
          admin_password_hash?: string
          id?: number
          staff_password_hash?: string | null
          updated_at?: string
          user_password_hash?: string
        }
        Relationships: []
      }
      bath_coupons: {
        Row: {
          amount: number
          cash_at: string | null
          created_at: string
          id: string
          name: string
          paid_cash: boolean
          paid_transfer: boolean
          qty: number
          season_id: string
          transfer_at: string | null
          weekday: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          cash_at?: string | null
          created_at?: string
          id?: string
          name: string
          paid_cash?: boolean
          paid_transfer?: boolean
          qty?: number
          season_id: string
          transfer_at?: string | null
          weekday?: string | null
        }
        Update: {
          amount?: number
          cash_at?: string | null
          created_at?: string
          id?: string
          name?: string
          paid_cash?: boolean
          paid_transfer?: boolean
          qty?: number
          season_id?: string
          transfer_at?: string | null
          weekday?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bath_coupons_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      church_payments: {
        Row: {
          amount: number
          cash_at: string | null
          church_id: string
          created_at: string
          id: string
          paid_cash: boolean
          paid_transfer: boolean
          season_id: string
          transfer_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          cash_at?: string | null
          church_id: string
          created_at?: string
          id?: string
          paid_cash?: boolean
          paid_transfer?: boolean
          season_id: string
          transfer_at?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          cash_at?: string | null
          church_id?: string
          created_at?: string
          id?: string
          paid_cash?: boolean
          paid_transfer?: boolean
          season_id?: string
          transfer_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "church_payments_church_id_fkey"
            columns: ["church_id"]
            isOneToOne: true
            referencedRelation: "churches"
            referencedColumns: ["id"]
          },
        ]
      }
      churches: {
        Row: {
          actual_count: number | null
          checked_in_at: string | null
          contact_name: string | null
          created_at: string
          denomination: string | null
          id: string
          is_checked_in: boolean
          memo: string | null
          name: string
          phone: string | null
          primary_pre_registration_id: string | null
          season_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          actual_count?: number | null
          checked_in_at?: string | null
          contact_name?: string | null
          created_at?: string
          denomination?: string | null
          id?: string
          is_checked_in?: boolean
          memo?: string | null
          name: string
          phone?: string | null
          primary_pre_registration_id?: string | null
          season_id: string
          source?: string
        }
        Update: {
          actual_count?: number | null
          checked_in_at?: string | null
          contact_name?: string | null
          created_at?: string
          denomination?: string | null
          id?: string
          is_checked_in?: boolean
          memo?: string | null
          name?: string
          phone?: string | null
          primary_pre_registration_id?: string | null
          season_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "churches_primary_pre_registration_id_fkey"
            columns: ["primary_pre_registration_id"]
            isOneToOne: false
            referencedRelation: "pre_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "churches_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      duplicate_dismissals: {
        Row: {
          church_a_id: string
          church_b_id: string
          created_at: string
          id: string
          note: string | null
          season_id: string
        }
        ComputedFields: never
        Insert: {
          church_a_id: string
          church_b_id: string
          created_at?: string
          id?: string
          note?: string | null
          season_id: string
        }
        Update: {
          church_a_id?: string
          church_b_id?: string
          created_at?: string
          id?: string
          note?: string | null
          season_id?: string
        }
        Relationships: []
      }
      imweb_auto_payment_log: {
        Row: {
          amount: number
          id: string
          paid_at: string
          pre_registration_id: string
          season_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          paid_at?: string
          pre_registration_id: string
          season_id: string
        }
        Update: {
          amount?: number
          id?: string
          paid_at?: string
          pre_registration_id?: string
          season_id?: string
        }
        Relationships: []
      }
      imweb_fee_attempts: {
        Row: {
          attempted_at: string
          id: string
          message_id: string | null
          order_no: string
          reason: string | null
          recipient_hash: string
          season_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          message_id?: string | null
          order_no: string
          reason?: string | null
          recipient_hash: string
          season_id: string
          status: string
        }
        Update: {
          attempted_at?: string
          id?: string
          message_id?: string | null
          order_no?: string
          reason?: string | null
          recipient_hash?: string
          season_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "imweb_fee_attempts_order_no_fkey"
            columns: ["order_no"]
            isOneToOne: false
            referencedRelation: "imweb_orders"
            referencedColumns: ["order_no"]
          },
          {
            foreignKeyName: "imweb_fee_attempts_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      imweb_fee_paid_attempts: {
        Row: {
          attempted_at: string
          id: string
          message_id: string | null
          order_no: string
          reason: string | null
          recipient_hash: string
          season_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          message_id?: string | null
          order_no: string
          reason?: string | null
          recipient_hash: string
          season_id: string
          status: string
        }
        Update: {
          attempted_at?: string
          id?: string
          message_id?: string | null
          order_no?: string
          reason?: string | null
          recipient_hash?: string
          season_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "imweb_fee_paid_attempts_order_no_fkey"
            columns: ["order_no"]
            isOneToOne: false
            referencedRelation: "imweb_orders"
            referencedColumns: ["order_no"]
          },
          {
            foreignKeyName: "imweb_fee_paid_attempts_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      imweb_operation_locks: {
        Row: {
          owner: string
          resource_key: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          owner: string
          resource_key: string
          started_at?: string
        }
        Update: {
          owner?: string
          resource_key?: string
          started_at?: string
        }
        Relationships: []
      }
      imweb_order_links: {
        Row: {
          manual: boolean
          order_no: string
          pre_registration_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          manual?: boolean
          order_no: string
          pre_registration_id?: string | null
          updated_at?: string
        }
        Update: {
          manual?: boolean
          order_no?: string
          pre_registration_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imweb_order_links_order_no_fkey"
            columns: ["order_no"]
            isOneToOne: true
            referencedRelation: "imweb_orders"
            referencedColumns: ["order_no"]
          },
        ]
      }
      imweb_orders: {
        Row: {
          church_name: string
          denomination: string
          manager_name: string
          manager_phone: string
          order_no: string
          order_time: string
          pay_type: string
          payment_time: string | null
          prod_no: number[]
          quantity: number
          region: string | null
          region_fetched_at: string | null
          season_id: string
          status: string
          synced_at: string
          total_price: number
        }
        ComputedFields: never
        Insert: {
          church_name?: string
          denomination?: string
          manager_name?: string
          manager_phone?: string
          order_no: string
          order_time: string
          pay_type: string
          payment_time?: string | null
          prod_no: number[]
          quantity?: number
          region?: string | null
          region_fetched_at?: string | null
          season_id: string
          status: string
          synced_at: string
          total_price?: number
        }
        Update: {
          church_name?: string
          denomination?: string
          manager_name?: string
          manager_phone?: string
          order_no?: string
          order_time?: string
          pay_type?: string
          payment_time?: string | null
          prod_no?: number[]
          quantity?: number
          region?: string | null
          region_fetched_at?: string | null
          season_id?: string
          status?: string
          synced_at?: string
          total_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "imweb_orders_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      imweb_roster_attempts: {
        Row: {
          attempted_at: string
          id: string
          message_id: string | null
          order_no: string
          reason: string | null
          recipient_hash: string
          season_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          message_id?: string | null
          order_no: string
          reason?: string | null
          recipient_hash: string
          season_id: string
          status: string
        }
        Update: {
          attempted_at?: string
          id?: string
          message_id?: string | null
          order_no?: string
          reason?: string | null
          recipient_hash?: string
          season_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "imweb_roster_attempts_order_no_fkey"
            columns: ["order_no"]
            isOneToOne: false
            referencedRelation: "imweb_orders"
            referencedColumns: ["order_no"]
          },
        ]
      }
      imweb_roster_config: {
        Row: {
          id: number
          template_approved: boolean
        }
        ComputedFields: never
        Insert: {
          id?: number
          template_approved?: boolean
        }
        Update: {
          id?: number
          template_approved?: boolean
        }
        Relationships: []
      }
      imweb_send_contacts: {
        Row: {
          manager_name: string | null
          order_no: string
          phone: string
          season_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          manager_name?: string | null
          order_no: string
          phone: string
          season_id: string
          updated_at?: string
        }
        Update: {
          manager_name?: string | null
          order_no?: string
          phone?: string
          season_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imweb_send_contacts_order_no_fkey"
            columns: ["order_no"]
            isOneToOne: true
            referencedRelation: "imweb_orders"
            referencedColumns: ["order_no"]
          },
          {
            foreignKeyName: "imweb_send_contacts_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      imweb_sync_state: {
        Row: {
          season_id: string
          synced_at: string | null
        }
        ComputedFields: never
        Insert: {
          season_id: string
          synced_at?: string | null
        }
        Update: {
          season_id?: string
          synced_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "imweb_sync_state_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: true
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      lodgings: {
        Row: {
          active: boolean
          building: string
          capacity: number
          created_at: string
          floor: string | null
          gender: string | null
          id: string
          name: string
          note: string | null
          season_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          building: string
          capacity?: number
          created_at?: string
          floor?: string | null
          gender?: string | null
          id?: string
          name: string
          note?: string | null
          season_id: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          building?: string
          capacity?: number
          created_at?: string
          floor?: string | null
          gender?: string | null
          id?: string
          name?: string
          note?: string | null
          season_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "lodgings_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      ocr_config: {
        Row: {
          api_key: string | null
          backup_api_key: string | null
          base_url: string | null
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key?: string | null
          backup_api_key?: string | null
          base_url?: string | null
          id: number
          updated_at?: string
        }
        Update: {
          api_key?: string | null
          backup_api_key?: string | null
          base_url?: string | null
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      people: {
        Row: {
          age_group: string
          church_id: string
          created_at: string
          gender: string
          id: string
          lodging: boolean
          lodging_id: string | null
          name: string
          note: string | null
          pre_registration_id: string | null
        }
        ComputedFields: never
        Insert: {
          age_group: string
          church_id: string
          created_at?: string
          gender: string
          id?: string
          lodging?: boolean
          lodging_id?: string | null
          name: string
          note?: string | null
          pre_registration_id?: string | null
        }
        Update: {
          age_group?: string
          church_id?: string
          created_at?: string
          gender?: string
          id?: string
          lodging?: boolean
          lodging_id?: string | null
          name?: string
          note?: string | null
          pre_registration_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "people_church_id_fkey"
            columns: ["church_id"]
            isOneToOne: false
            referencedRelation: "churches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_lodging_id_fkey"
            columns: ["lodging_id"]
            isOneToOne: false
            referencedRelation: "lodgings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_pre_registration_id_fkey"
            columns: ["pre_registration_id"]
            isOneToOne: false
            referencedRelation: "pre_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      places: {
        Row: {
          created_at: string
          id: string
          name: string
          note: string | null
          purpose: string | null
          season_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          note?: string | null
          purpose?: string | null
          season_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          purpose?: string | null
          season_id?: string
        }
        Relationships: []
      }
      pre_registration_cancellations: {
        Row: {
          excluded_at: string
          original_church_id: string | null
          original_status: string
          pre_registration_id: string
          restored_at: string | null
          restored_order_state: string | null
          season_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          excluded_at?: string
          original_church_id?: string | null
          original_status: string
          pre_registration_id: string
          restored_at?: string | null
          restored_order_state?: string | null
          season_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          excluded_at?: string
          original_church_id?: string | null
          original_status?: string
          pre_registration_id?: string
          restored_at?: string | null
          restored_order_state?: string | null
          season_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      pre_registration_changes: {
        Row: {
          actor: string | null
          after_count: number
          before_count: number
          change_type: string
          created_at: string
          details: NonNullable<Json>
          fee_delta: number
          id: string
          note: string | null
          pre_registration_id: string
          resolved: boolean
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          after_count?: number
          before_count?: number
          change_type: string
          created_at?: string
          details?: NonNullable<Json>
          fee_delta?: number
          id?: string
          note?: string | null
          pre_registration_id: string
          resolved?: boolean
        }
        Update: {
          actor?: string | null
          after_count?: number
          before_count?: number
          change_type?: string
          created_at?: string
          details?: NonNullable<Json>
          fee_delta?: number
          id?: string
          note?: string | null
          pre_registration_id?: string
          resolved?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pre_registration_changes_pre_registration_id_fkey"
            columns: ["pre_registration_id"]
            isOneToOne: false
            referencedRelation: "pre_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      pre_registration_handover_notes: {
        Row: {
          memo: string | null
          original_manager_name: string | null
          original_manager_phone: string | null
          pre_registration_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          memo?: string | null
          original_manager_name?: string | null
          original_manager_phone?: string | null
          pre_registration_id: string
          updated_at?: string
        }
        Update: {
          memo?: string | null
          original_manager_name?: string | null
          original_manager_phone?: string | null
          pre_registration_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      pre_registration_members: {
        Row: {
          category: string
          created_at: string
          id: string
          lodging_type: string
          name: string
          person_id: string | null
          phone: string | null
          pre_registration_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          lodging_type?: string
          name: string
          person_id?: string | null
          phone?: string | null
          pre_registration_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          lodging_type?: string
          name?: string
          person_id?: string | null
          phone?: string | null
          pre_registration_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pre_registration_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_registration_members_pre_registration_id_fkey"
            columns: ["pre_registration_id"]
            isOneToOne: false
            referencedRelation: "pre_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      pre_registration_notification_attempts: {
        Row: {
          attempted_at: string
          automatic: boolean
          failure_reason: string | null
          fallback_enabled: boolean
          id: string
          message_id: string | null
          pre_registration_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          automatic: boolean
          failure_reason?: string | null
          fallback_enabled?: boolean
          id?: string
          message_id?: string | null
          pre_registration_id: string
          status: string
        }
        Update: {
          attempted_at?: string
          automatic?: boolean
          failure_reason?: string | null
          fallback_enabled?: boolean
          id?: string
          message_id?: string | null
          pre_registration_id?: string
          status?: string
        }
        Relationships: []
      }
      pre_registration_notifications: {
        Row: {
          attempted_at: string | null
          automatic_attempted: boolean
          failure_reason: string | null
          lock_id: string | null
          message_id: string | null
          pre_registration_id: string
          sent_at: string | null
          status: string
          success_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string | null
          automatic_attempted?: boolean
          failure_reason?: string | null
          lock_id?: string | null
          message_id?: string | null
          pre_registration_id: string
          sent_at?: string | null
          status?: string
          success_at?: string | null
          updated_at?: string
        }
        Update: {
          attempted_at?: string | null
          automatic_attempted?: boolean
          failure_reason?: string | null
          lock_id?: string | null
          message_id?: string | null
          pre_registration_id?: string
          sent_at?: string | null
          status?: string
          success_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      pre_registrations: {
        Row: {
          access_token: string
          applied_at: string | null
          church_id: string | null
          church_name: string
          created_at: string
          denomination: string | null
          expected_fee: number
          head_count: number
          id: string
          manager_name: string
          manager_phone: string
          paid: boolean
          paid_at: string | null
          region_sido: string | null
          region_sigungu: string | null
          road_address: string | null
          season_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string
          applied_at?: string | null
          church_id?: string | null
          church_name: string
          created_at?: string
          denomination?: string | null
          expected_fee?: number
          head_count?: number
          id?: string
          manager_name: string
          manager_phone: string
          paid?: boolean
          paid_at?: string | null
          region_sido?: string | null
          region_sigungu?: string | null
          road_address?: string | null
          season_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          applied_at?: string | null
          church_id?: string | null
          church_name?: string
          created_at?: string
          denomination?: string | null
          expected_fee?: number
          head_count?: number
          id?: string
          manager_name?: string
          manager_phone?: string
          paid?: boolean
          paid_at?: string | null
          region_sido?: string | null
          region_sigungu?: string | null
          road_address?: string | null
          season_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pre_registrations_church_id_fkey"
            columns: ["church_id"]
            isOneToOne: false
            referencedRelation: "churches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_registrations_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_layout: {
        Row: {
          id: number
          layout: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          layout?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: number
          layout?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      registration_operation_locks: {
        Row: {
          owner: string
          resource_key: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          owner: string
          resource_key: string
          started_at?: string
        }
        Update: {
          owner?: string
          resource_key?: string
          started_at?: string
        }
        Relationships: []
      }
      registration_trash: {
        Row: {
          church_name: string
          deleted_at: string
          head_count: number
          id: string
          manager_name: string | null
          original_status: string
          season_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          church_name?: string
          deleted_at?: string
          head_count?: number
          id?: string
          manager_name?: string | null
          original_status: string
          season_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          church_name?: string
          deleted_at?: string
          head_count?: number
          id?: string
          manager_name?: string | null
          original_status?: string
          season_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      season_guides: {
        Row: {
          body: string
          season_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          season_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          season_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_guides_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: true
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          end_date: string | null
          id: string
          is_active: boolean
          name: string
          start_date: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          id?: string
          is_active?: boolean
          name: string
          start_date?: string | null
        }
        Update: {
          created_at?: string
          end_date?: string | null
          id?: string
          is_active?: boolean
          name?: string
          start_date?: string | null
        }
        Relationships: []
      }
      segue_merge_log: {
        Row: {
          from_church_id: string
          id: string
          moved_at: string
          person_id: string
          season_id: string
          to_church_id: string
        }
        ComputedFields: never
        Insert: {
          from_church_id: string
          id?: string
          moved_at?: string
          person_id: string
          season_id: string
          to_church_id: string
        }
        Update: {
          from_church_id?: string
          id?: string
          moved_at?: string
          person_id?: string
          season_id?: string
          to_church_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_lodging_gender_plan: {
        Args: { p_changes: Json; p_rooms: Json; p_season: string }
        Returns: number
      }
      archive_homepage_cancellation: {
        Args: { p_id: string; p_season: string }
        Returns: Json
      }
      change_passwords: {
        Args: {
          current_admin: string
          new_admin: string
          new_staff: string
          new_user: string
        }
        Returns: undefined
      }
      claim_imweb_operation: {
        Args: { p_key: string; p_owner: string }
        Returns: boolean
      }
      claim_pre_registration_notification: {
        Args: { p_automatic: boolean; p_id: string; p_lock: string }
        Returns: boolean
      }
      claim_registration_operation: {
        Args: {
          p_owner: string
          p_registration: string
          p_target_church?: string
        }
        Returns: boolean
      }
      commit_imweb_sync: {
        Args: {
          p_links: Json
          p_orders: Json
          p_season: string
          p_time: string
        }
        Returns: undefined
      }
      commit_imweb_sync_with_region: {
        Args: {
          p_links: Json
          p_orders: Json
          p_season: string
          p_time: string
        }
        Returns: undefined
      }
      consume_camp_tick: { Args: { p_ticket: string }; Returns: Json }
      finish_pre_registration_notification: {
        Args: {
          p_automatic: boolean
          p_fallback: boolean
          p_id: string
          p_lock: string
          p_message_id: string
          p_reason: string
          p_status: string
        }
        Returns: boolean
      }
      force_release_registration_operation: {
        Args: { p_owner: string }
        Returns: number
      }
      gen_pre_reg_token: { Args: Record<PropertyKey, never>; Returns: string }
      lodging_gender_plan_ready: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ocr_backup_key_update: {
        Args: { current_admin: string; new_key: string }
        Returns: Json
      }
      ocr_config_update: {
        Args: {
          current_admin: string
          new_api_key: string
          new_base_url: string
        }
        Returns: Json
      }
      ocr_status: { Args: Record<PropertyKey, never>; Returns: Json }
      release_imweb_operation: {
        Args: { p_key: string; p_owner: string }
        Returns: undefined
      }
      release_registration_operation: {
        Args: { p_owner: string }
        Returns: undefined
      }
      reset_season_items: {
        Args: { p_items: string[]; p_season: string }
        Returns: Json
      }
      restore_homepage_cancellation: {
        Args: { p_id: string; p_season: string }
        Returns: Json
      }
      restore_single_registration: {
        Args: { p_season: string; p_trash: string }
        Returns: Json
      }
      stale_registration_operation_locks: {
        Args: Record<PropertyKey, never>
        Returns: {
          owner: string
          resource_keys: string[]
          started_at: string
        }[]
      }
      trash_season_registrations:
        | { Args: { p_kind: string; p_season: string }; Returns: number }
        | {
            Args: { p_ids: string[]; p_kind: string; p_season: string }
            Returns: number
          }
      trash_single_registration: {
        Args: { p_id: string; p_season: string }
        Returns: Json
      }
      verify_password: { Args: { p: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
