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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      admin_notifications: {
        Row: {
          body: string
          created_at: string | null
          id: string
          properties: Json | null
          read: boolean
          read_at: string | null
          severity: string
          title: string
          type: string
          whatsapp_sent: boolean
          whatsapp_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string | null
          id?: string
          properties?: Json | null
          read?: boolean
          read_at?: string | null
          severity?: string
          title: string
          type: string
          whatsapp_sent?: boolean
          whatsapp_sent_at?: string | null
        }
        Update: {
          body?: string
          created_at?: string | null
          id?: string
          properties?: Json | null
          read?: boolean
          read_at?: string | null
          severity?: string
          title?: string
          type?: string
          whatsapp_sent?: boolean
          whatsapp_sent_at?: string | null
        }
        Relationships: []
      }
      ai_request_log: {
        Row: {
          cached: boolean | null
          cost_usd: number | null
          created_at: string | null
          feature: string
          id: string
          input_tokens: number | null
          model: string
          output_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cached?: boolean | null
          cost_usd?: number | null
          created_at?: string | null
          feature: string
          id?: string
          input_tokens?: number | null
          model: string
          output_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cached?: boolean | null
          cost_usd?: number | null
          created_at?: string | null
          feature?: string
          id?: string
          input_tokens?: number | null
          model?: string
          output_tokens?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_response_cache: {
        Row: {
          cache_key: string
          created_at: string | null
          expires_at: string
          id: string
          response_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string | null
          expires_at: string
          id?: string
          response_json: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          created_at?: string | null
          expires_at?: string
          id?: string
          response_json?: NonNullable<Json>
        }
        Relationships: []
      }
      ai_trip_plans: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_public: boolean
          prompt: NonNullable<Json>
          result: NonNullable<Json>
          trip_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_public?: boolean
          prompt: NonNullable<Json>
          result: NonNullable<Json>
          trip_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_public?: boolean
          prompt?: NonNullable<Json>
          result?: NonNullable<Json>
          trip_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_trip_plans_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_counters: {
        Row: {
          count: number
          endpoint: string
          user_id: string
          window_start_utc: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          endpoint: string
          user_id: string
          window_start_utc: string
        }
        Update: {
          count?: number
          endpoint?: string
          user_id?: string
          window_start_utc?: string
        }
        Relationships: []
      }
      analytics_events: {
        Row: {
          created_at: string | null
          event_name: string
          id: string
          properties: Json | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          event_name: string
          id?: string
          properties?: Json | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          event_name?: string
          id?: string
          properties?: Json | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      anonymous_trips: {
        Row: {
          anon_session_id: string
          claimed_at: string | null
          claimed_by_user_id: string | null
          claimed_trip_id: string | null
          created_at: string
          id: string
          payload: NonNullable<Json>
          prompt: string | null
          source_ip: unknown
        }
        ComputedFields: never
        Insert: {
          anon_session_id: string
          claimed_at?: string | null
          claimed_by_user_id?: string | null
          claimed_trip_id?: string | null
          created_at?: string
          id?: string
          payload: NonNullable<Json>
          prompt?: string | null
          source_ip?: unknown
        }
        Update: {
          anon_session_id?: string
          claimed_at?: string | null
          claimed_by_user_id?: string | null
          claimed_trip_id?: string | null
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          prompt?: string | null
          source_ip?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "anonymous_trips_claimed_trip_id_fkey"
            columns: ["claimed_trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      attachments: {
        Row: {
          booking_data: Json | null
          created_at: string
          created_by: string | null
          file_path: string | null
          id: string
          is_private: boolean
          itinerary_item_id: string | null
          notes: string | null
          og_description: string | null
          og_image_url: string | null
          og_title: string | null
          title: string
          trip_id: string
          type: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          booking_data?: Json | null
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          is_private?: boolean
          itinerary_item_id?: string | null
          notes?: string | null
          og_description?: string | null
          og_image_url?: string | null
          og_title?: string | null
          title: string
          trip_id: string
          type: string
          url?: string | null
        }
        Update: {
          booking_data?: Json | null
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          is_private?: boolean
          itinerary_item_id?: string | null
          notes?: string | null
          og_description?: string | null
          og_image_url?: string | null
          og_title?: string | null
          title?: string
          trip_id?: string
          type?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attachments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_itinerary_item_id_fkey"
            columns: ["itinerary_item_id"]
            isOneToOne: false
            referencedRelation: "itinerary_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          attachment_id: string | null
          body: string
          created_at: string
          id: string
          itinerary_item_id: string | null
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_id?: string | null
          body: string
          created_at?: string
          id?: string
          itinerary_item_id?: string | null
          trip_id: string
          user_id: string
        }
        Update: {
          attachment_id?: string | null
          body?: string
          created_at?: string
          id?: string
          itinerary_item_id?: string | null
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_attachment_id_fkey"
            columns: ["attachment_id"]
            isOneToOne: false
            referencedRelation: "attachments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_itinerary_item_id_fkey"
            columns: ["itinerary_item_id"]
            isOneToOne: false
            referencedRelation: "itinerary_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      concierge_messages: {
        Row: {
          content: string | null
          created_at: string
          id: string
          role: string
          suggestions: Json | null
          trip_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          id?: string
          role?: string
          suggestions?: Json | null
          trip_id: string
          user_id?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          role?: string
          suggestions?: Json | null
          trip_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "concierge_messages_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      concierge_reactions: {
        Row: {
          created_at: string
          id: string
          message_id: string
          suggestion_index: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_id: string
          suggestion_index: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_id?: string
          suggestion_index?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "concierge_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "concierge_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      date_option_votes: {
        Row: {
          date_option_id: string
          id: string
          user_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          date_option_id: string
          id?: string
          user_id: string
          value: string
        }
        Update: {
          date_option_id?: string
          id?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_option_votes_date_option_id_fkey"
            columns: ["date_option_id"]
            isOneToOne: false
            referencedRelation: "proposal_date_options"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      entry_requirements_cache: {
        Row: {
          cache_key: string
          expires_at: string
          generated_at: string
          id: string
          response_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          expires_at?: string
          generated_at?: string
          id?: string
          response_json: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          expires_at?: string
          generated_at?: string
          id?: string
          response_json?: NonNullable<Json>
        }
        Relationships: []
      }
      exchange_rate_cache: {
        Row: {
          base_currency: string
          fetched_at: string | null
          rates: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          base_currency: string
          fetched_at?: string | null
          rates: NonNullable<Json>
        }
        Update: {
          base_currency?: string
          fetched_at?: string | null
          rates?: NonNullable<Json>
        }
        Relationships: []
      }
      expense_line_item_claims: {
        Row: {
          claimed_quantity: number
          created_at: string
          id: string
          line_item_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_quantity?: number
          created_at?: string
          id?: string
          line_item_id: string
          user_id: string
        }
        Update: {
          claimed_quantity?: number
          created_at?: string
          id?: string
          line_item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_line_item_claims_line_item_id_fkey"
            columns: ["line_item_id"]
            isOneToOne: false
            referencedRelation: "expense_line_items"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_line_items: {
        Row: {
          created_at: string
          expense_id: string
          id: string
          is_shared: boolean
          name: string
          quantity: number
          total_price: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expense_id: string
          id?: string
          is_shared?: boolean
          name: string
          quantity?: number
          total_price: number
          unit_price: number
        }
        Update: {
          created_at?: string
          expense_id?: string
          id?: string
          is_shared?: boolean
          name?: string
          quantity?: number
          total_price?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "expense_line_items_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_splits: {
        Row: {
          expense_id: string
          id: string
          share_amount: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expense_id: string
          id?: string
          share_amount: number
          user_id: string
        }
        Update: {
          expense_id?: string
          id?: string
          share_amount?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_splits_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          currency: string
          fx_base: string | null
          fx_rate: number | null
          id: string
          incurred_on: string
          itinerary_item_id: string | null
          notes: string | null
          payer_id: string | null
          receipt_image_path: string | null
          settle_currency: string | null
          settle_rate: number | null
          split_type: string
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          created_at?: string
          currency?: string
          fx_base?: string | null
          fx_rate?: number | null
          id?: string
          incurred_on: string
          itinerary_item_id?: string | null
          notes?: string | null
          payer_id?: string | null
          receipt_image_path?: string | null
          settle_currency?: string | null
          settle_rate?: number | null
          split_type?: string
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          currency?: string
          fx_base?: string | null
          fx_rate?: number | null
          id?: string
          incurred_on?: string
          itinerary_item_id?: string | null
          notes?: string | null
          payer_id?: string | null
          receipt_image_path?: string | null
          settle_currency?: string | null
          settle_rate?: number | null
          split_type?: string
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_itinerary_item_id_fkey"
            columns: ["itinerary_item_id"]
            isOneToOne: false
            referencedRelation: "itinerary_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          admin_notes: string | null
          ai_category: string | null
          ai_fix: string | null
          ai_severity: string | null
          ai_summary: string | null
          app_version: string | null
          body: string | null
          category: string | null
          created_at: string
          hint_rating: string | null
          id: string
          metadata: Json | null
          rating: number
          read_at: string | null
          route: string | null
          screenshot_url: string | null
          status: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          ai_category?: string | null
          ai_fix?: string | null
          ai_severity?: string | null
          ai_summary?: string | null
          app_version?: string | null
          body?: string | null
          category?: string | null
          created_at?: string
          hint_rating?: string | null
          id?: string
          metadata?: Json | null
          rating?: number
          read_at?: string | null
          route?: string | null
          screenshot_url?: string | null
          status?: string | null
          user_id: string
        }
        Update: {
          admin_notes?: string | null
          ai_category?: string | null
          ai_fix?: string | null
          ai_severity?: string | null
          ai_summary?: string | null
          app_version?: string | null
          body?: string | null
          category?: string | null
          created_at?: string
          hint_rating?: string | null
          id?: string
          metadata?: Json | null
          rating?: number
          read_at?: string | null
          route?: string | null
          screenshot_url?: string | null
          status?: string | null
          user_id?: string
        }
        Relationships: []
      }
      fx_daily_rates: {
        Row: {
          currency: string
          per_eur: number
          rate_date: string
          source: string
        }
        ComputedFields: never
        Insert: {
          currency: string
          per_eur: number
          rate_date: string
          source?: string
        }
        Update: {
          currency?: string
          per_eur?: number
          rate_date?: string
          source?: string
        }
        Relationships: []
      }
      invite_redemptions: {
        Row: {
          id: string
          invite_id: string
          redeemed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          invite_id: string
          redeemed_at?: string
          user_id: string
        }
        Update: {
          id?: string
          invite_id?: string
          redeemed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_redemptions_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "invites"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          created_by: string | null
          expires_at: string
          id: string
          revoked_at: string | null
          role: string
          token: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          expires_at: string
          id?: string
          revoked_at?: string | null
          role?: string
          token: string
          trip_id: string
        }
        Update: {
          created_by?: string | null
          expires_at?: string
          id?: string
          revoked_at?: string | null
          role?: string
          token?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      itinerary_attendance: {
        Row: {
          id: string
          itinerary_item_id: string
          status: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          itinerary_item_id: string
          status: string
          trip_id: string
          user_id: string
        }
        Update: {
          id?: string
          itinerary_item_id?: string
          status?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "itinerary_attendance_itinerary_item_id_fkey"
            columns: ["itinerary_item_id"]
            isOneToOne: false
            referencedRelation: "itinerary_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itinerary_attendance_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      itinerary_items: {
        Row: {
          created_at: string
          created_by: string
          day_date: string
          end_time: string | null
          id: string
          location_text: string | null
          notes: string | null
          sort_order: number
          source_attachment_id: string | null
          source_slot: string | null
          start_time: string | null
          status: string
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          day_date: string
          end_time?: string | null
          id?: string
          location_text?: string | null
          notes?: string | null
          sort_order?: number
          source_attachment_id?: string | null
          source_slot?: string | null
          start_time?: string | null
          status?: string
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          day_date?: string
          end_time?: string | null
          id?: string
          location_text?: string | null
          notes?: string | null
          sort_order?: number
          source_attachment_id?: string | null
          source_slot?: string | null
          start_time?: string | null
          status?: string
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "itinerary_items_source_attachment_id_fkey"
            columns: ["source_attachment_id"]
            isOneToOne: false
            referencedRelation: "attachments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itinerary_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          account_name: string | null
          iban: string | null
          note: string | null
          paypal: string | null
          revolut: string | null
          updated_at: string
          user_id: string
          wise: string | null
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          iban?: string | null
          note?: string | null
          paypal?: string | null
          revolut?: string | null
          updated_at?: string
          user_id: string
          wise?: string | null
        }
        Update: {
          account_name?: string | null
          iban?: string | null
          note?: string | null
          paypal?: string | null
          revolut?: string | null
          updated_at?: string
          user_id?: string
          wise?: string | null
        }
        Relationships: []
      }
      place_details_cache: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          query_text: string
          response: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          query_text: string
          response: NonNullable<Json>
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          query_text?: string
          response?: NonNullable<Json>
        }
        Relationships: []
      }
      places_cache: {
        Row: {
          cache_key: string
          cache_tier: string
          cached_at: string
          data: NonNullable<Json>
          expires_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          cache_tier: string
          cached_at?: string
          data: NonNullable<Json>
          expires_at: string
          id?: string
        }
        Update: {
          cache_key?: string
          cache_tier?: string
          cached_at?: string
          data?: NonNullable<Json>
          expires_at?: string
          id?: string
        }
        Relationships: []
      }
      plan_activity_comments: {
        Row: {
          activity_key: string
          created_at: string
          id: string
          plan_id: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_key: string
          created_at?: string
          id?: string
          plan_id: string
          text: string
          user_id: string
        }
        Update: {
          activity_key?: string
          created_at?: string
          id?: string
          plan_id?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_activity_comments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "ai_trip_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_activity_reactions: {
        Row: {
          activity_key: string
          created_at: string
          emoji: string
          id: string
          plan_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_key: string
          created_at?: string
          emoji: string
          id?: string
          plan_id: string
          user_id: string
        }
        Update: {
          activity_key?: string
          created_at?: string
          emoji?: string
          id?: string
          plan_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_activity_reactions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "ai_trip_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      poll_options: {
        Row: {
          end_date: string | null
          id: string
          label: string
          poll_id: string
          sort_order: number
          start_date: string | null
        }
        ComputedFields: never
        Insert: {
          end_date?: string | null
          id?: string
          label: string
          poll_id: string
          sort_order?: number
          start_date?: string | null
        }
        Update: {
          end_date?: string | null
          id?: string
          label?: string
          poll_id?: string
          sort_order?: number
          start_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "poll_options_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id"]
          },
        ]
      }
      polls: {
        Row: {
          created_at: string
          id: string
          multi_select: boolean
          status: string
          title: string
          trip_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          multi_select?: boolean
          status?: string
          title: string
          trip_id: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          multi_select?: boolean
          status?: string
          title?: string
          trip_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "polls_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          admin_notes: string | null
          avatar_url: string | null
          confirmed_adult: boolean
          created_at: string
          default_currency: string | null
          display_name: string | null
          feature_flags: NonNullable<Json>
          id: string
          nationalities: string[]
          nationality_iso: string | null
          notification_preferences: NonNullable<Json>
          referral_code: string | null
          referred_by: string | null
          secondary_nationality_iso: string | null
          stripe_customer_id: string | null
          subscription_expires_at: string | null
          subscription_status: string
          subscription_tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          avatar_url?: string | null
          confirmed_adult?: boolean
          created_at?: string
          default_currency?: string | null
          display_name?: string | null
          feature_flags?: NonNullable<Json>
          id: string
          nationalities?: string[]
          nationality_iso?: string | null
          notification_preferences?: NonNullable<Json>
          referral_code?: string | null
          referred_by?: string | null
          secondary_nationality_iso?: string | null
          stripe_customer_id?: string | null
          subscription_expires_at?: string | null
          subscription_status?: string
          subscription_tier?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          avatar_url?: string | null
          confirmed_adult?: boolean
          created_at?: string
          default_currency?: string | null
          display_name?: string | null
          feature_flags?: NonNullable<Json>
          id?: string
          nationalities?: string[]
          nationality_iso?: string | null
          notification_preferences?: NonNullable<Json>
          referral_code?: string | null
          referred_by?: string | null
          secondary_nationality_iso?: string | null
          stripe_customer_id?: string | null
          subscription_expires_at?: string | null
          subscription_status?: string
          subscription_tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_referred_by_fkey"
            columns: ["referred_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_date_options: {
        Row: {
          created_at: string
          created_by: string
          end_date: string
          id: string
          proposal_id: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          end_date: string
          id?: string
          proposal_id: string
          start_date: string
        }
        Update: {
          created_at?: string
          created_by?: string
          end_date?: string
          id?: string
          proposal_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_date_options_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "trip_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_reactions: {
        Row: {
          id: string
          proposal_id: string
          user_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          proposal_id: string
          user_id: string
          value: string
        }
        Update: {
          id?: string
          proposal_id?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_reactions_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "trip_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          created_at: string
          device_name: string | null
          endpoint: string
          id: string
          keys: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_name?: string | null
          endpoint: string
          id?: string
          keys: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          device_name?: string | null
          endpoint?: string
          id?: string
          keys?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      shared_items: {
        Row: {
          claimed_by: string | null
          created_at: string
          created_by: string
          id: string
          title: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          title: string
          trip_id: string
        }
        Update: {
          claimed_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          title?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_items_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      trip_entry_requirement_acknowledgments: {
        Row: {
          acknowledged_at: string
          id: string
          requirement_name: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          id?: string
          requirement_name: string
          trip_id: string
          user_id: string
        }
        Update: {
          acknowledged_at?: string
          id?: string
          requirement_name?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_entry_requirement_acknowledgments_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_idea_votes: {
        Row: {
          created_at: string
          id: string
          idea_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          idea_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          idea_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_idea_votes_idea_id_fkey"
            columns: ["idea_id"]
            isOneToOne: false
            referencedRelation: "trip_ideas"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_ideas: {
        Row: {
          category: string | null
          created_at: string
          created_by: string
          id: string
          status: string
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by: string
          id?: string
          status?: string
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string
          id?: string
          status?: string
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_ideas_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_last_seen: {
        Row: {
          last_seen_at: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          trip_id: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_last_seen_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_members: {
        Row: {
          attendance_status: string
          id: string
          joined_at: string
          role: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attendance_status?: string
          id?: string
          joined_at?: string
          role: string
          trip_id: string
          user_id: string
        }
        Update: {
          attendance_status?: string
          id?: string
          joined_at?: string
          role?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_proposals: {
        Row: {
          created_at: string
          created_by: string
          destination: string
          end_date: string | null
          id: string
          note: string | null
          start_date: string | null
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          destination: string
          end_date?: string | null
          id?: string
          note?: string | null
          start_date?: string | null
          trip_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          destination?: string
          end_date?: string | null
          id?: string
          note?: string | null
          start_date?: string | null
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_proposals_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_route_stops: {
        Row: {
          confirmed_at: string
          confirmed_by: string
          destination: string
          end_date: string
          id: string
          notes: string | null
          proposal_id: string | null
          start_date: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          confirmed_by: string
          destination: string
          end_date: string
          id?: string
          notes?: string | null
          proposal_id?: string | null
          start_date: string
          trip_id: string
        }
        Update: {
          confirmed_at?: string
          confirmed_by?: string
          destination?: string
          end_date?: string
          id?: string
          notes?: string | null
          proposal_id?: string | null
          start_date?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_route_stops_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "trip_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_route_stops_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_share_tokens: {
        Row: {
          created_by: string | null
          expires_at: string
          id: string
          revoked_at: string | null
          token: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          expires_at: string
          id?: string
          revoked_at?: string | null
          token: string
          trip_id: string
        }
        Update: {
          created_by?: string | null
          expires_at?: string
          id?: string
          revoked_at?: string | null
          token?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_share_tokens_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_templates: {
        Row: {
          cached_at: string | null
          cached_from_trip_id: string | null
          cached_result: Json | null
          category: string
          chips: string[]
          country: string
          country_iso: string | null
          cover_image_url: string
          created_at: string
          curated_highlights: Json | null
          default_budget_tier: string
          default_pace: string
          default_vibes: string[]
          description: string
          destination: string
          display_order: number
          duration_days: number
          recommended_season: string | null
          slug: string
        }
        ComputedFields: never
        Insert: {
          cached_at?: string | null
          cached_from_trip_id?: string | null
          cached_result?: Json | null
          category: string
          chips?: string[]
          country: string
          country_iso?: string | null
          cover_image_url: string
          created_at?: string
          curated_highlights?: Json | null
          default_budget_tier?: string
          default_pace?: string
          default_vibes?: string[]
          description: string
          destination: string
          display_order?: number
          duration_days: number
          recommended_season?: string | null
          slug: string
        }
        Update: {
          cached_at?: string | null
          cached_from_trip_id?: string | null
          cached_result?: Json | null
          category?: string
          chips?: string[]
          country?: string
          country_iso?: string | null
          cover_image_url?: string
          created_at?: string
          curated_highlights?: Json | null
          default_budget_tier?: string
          default_pace?: string
          default_vibes?: string[]
          description?: string
          destination?: string
          display_order?: number
          duration_days?: number
          recommended_season?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_templates_cached_from_trip_id_fkey"
            columns: ["cached_from_trip_id"]
            isOneToOne: false
            referencedRelation: "ai_trip_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_traveller_passports: {
        Row: {
          created_at: string
          id: string
          is_primary: boolean
          nationality_iso: string
          traveller_name: string | null
          trip_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_primary?: boolean
          nationality_iso: string
          traveller_name?: string | null
          trip_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_primary?: boolean
          nationality_iso?: string
          traveller_name?: string | null
          trip_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_traveller_passports_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          cover_focal_point: string | null
          cover_image_path: string | null
          created_at: string
          destination: string | null
          destination_country_iso: string | null
          destination_image_url: string | null
          emoji: string | null
          enabled_modules: NonNullable<Json>
          ended_at: string | null
          id: string
          itinerary_title: string | null
          name: string
          route_locked: boolean
          settlement_currency: string
          share_permission: string
          status: string
          tentative_end_date: string | null
          tentative_start_date: string | null
          trip_code: string
          trip_name: string
          updated_at: string
          vibe_board_active: boolean
          vibe_board_locked: boolean
        }
        ComputedFields: never
        Insert: {
          cover_focal_point?: string | null
          cover_image_path?: string | null
          created_at?: string
          destination?: string | null
          destination_country_iso?: string | null
          destination_image_url?: string | null
          emoji?: string | null
          enabled_modules?: NonNullable<Json>
          ended_at?: string | null
          id?: string
          itinerary_title?: string | null
          name: string
          route_locked?: boolean
          settlement_currency?: string
          share_permission?: string
          status?: string
          tentative_end_date?: string | null
          tentative_start_date?: string | null
          trip_code: string
          trip_name: string
          updated_at?: string
          vibe_board_active?: boolean
          vibe_board_locked?: boolean
        }
        Update: {
          cover_focal_point?: string | null
          cover_image_path?: string | null
          created_at?: string
          destination?: string | null
          destination_country_iso?: string | null
          destination_image_url?: string | null
          emoji?: string | null
          enabled_modules?: NonNullable<Json>
          ended_at?: string | null
          id?: string
          itinerary_title?: string | null
          name?: string
          route_locked?: boolean
          settlement_currency?: string
          share_permission?: string
          status?: string
          tentative_end_date?: string | null
          tentative_start_date?: string | null
          trip_code?: string
          trip_name?: string
          updated_at?: string
          vibe_board_active?: boolean
          vibe_board_locked?: boolean
        }
        Relationships: []
      }
      vibe_responses: {
        Row: {
          answer_value: string
          created_at: string
          id: string
          question_key: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer_value: string
          created_at?: string
          id?: string
          question_key: string
          trip_id: string
          user_id: string
        }
        Update: {
          answer_value?: string
          created_at?: string
          id?: string
          question_key?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibe_responses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      votes: {
        Row: {
          id: string
          poll_option_id: string
          user_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          poll_option_id: string
          user_id: string
          value: string
        }
        Update: {
          id?: string
          poll_option_id?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "votes_poll_option_id_fkey"
            columns: ["poll_option_id"]
            isOneToOne: false
            referencedRelation: "poll_options"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_promote_plan_to_template: {
        Args: { _plan_id: string; _slug: string }
        Returns: Json
      }
      booking_parse_date: { Args: { _v: string }; Returns: string }
      booking_parse_time: { Args: { _v: string }; Returns: string }
      bump_ai_usage_counter: {
        Args: { _endpoint: string; _user_id: string; _window: string }
        Returns: number
      }
      check_error_spike: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_expired_entry_requirements_cache: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_expired_places_cache: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      clone_template_to_user_trip: { Args: { _slug: string }; Returns: Json }
      count_anon_generations_last_day: {
        Args: { p_anon_session_id: string }
        Returns: number
      }
      count_ip_anon_generations_last_day: {
        Args: { p_ip: unknown }
        Returns: number
      }
      count_user_trip_generations_last_hour: {
        Args: { p_user_id: string }
        Returns: number
      }
      create_expense_line_items_with_claims: {
        Args: { _assignments?: Json; _expense_id: string; _items: Json }
        Returns: undefined
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      delete_expense_line_items_and_claims: {
        Args: { _expense_id: string }
        Returns: undefined
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      fx_per_eur: {
        Args: { p_currency: string; p_date: string }
        Returns: number
      }
      generate_trip_code: { Args: Record<PropertyKey, never>; Returns: string }
      get_date_option_vote_counts: {
        Args: { _trip_id: string }
        Returns: {
          count: number
          date_option_id: string
          value: string
        }[]
      }
      get_legacy_service_role_jwt: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_poll_vote_counts: {
        Args: { _poll_id: string }
        Returns: {
          count: number
          poll_option_id: string
          value: string
        }[]
      }
      get_public_profiles: {
        Args: { _user_ids: string[] }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          nationality_iso: string
        }[]
      }
      get_trip_proposal_reaction_counts: {
        Args: { _trip_id: string }
        Returns: {
          count: number
          proposal_id: string
          value: string
        }[]
      }
      get_vibe_aggregates: {
        Args: { _trip_id: string }
        Returns: {
          answer_value: string
          question_key: string
          response_count: number
        }[]
      }
      get_vibe_respondent_count: { Args: { _trip_id: string }; Returns: number }
      is_platform_admin: { Args: { _user_id: string }; Returns: boolean }
      is_trip_admin_or_owner: {
        Args: { _trip_id: string; _user_id: string }
        Returns: boolean
      }
      is_trip_member: {
        Args: { _trip_id: string; _user_id: string }
        Returns: boolean
      }
      join_by_code: { Args: { _code: string }; Returns: Json }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      notify_trip_members_push: {
        Args: {
          p_body: string
          p_exclude: string
          p_pref_key: string
          p_title: string
          p_trip_id: string
          p_url: string
        }
        Returns: undefined
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      redeem_invite: { Args: { _token: string }; Returns: Json }
      regenerate_trip_code: { Args: { _trip_id: string }; Returns: Json }
      remove_trip_member: {
        Args: { _target_user_id: string; _trip_id: string }
        Returns: Json
      }
      replace_expense_splits: {
        Args: { _expense_id: string; _splits: Json }
        Returns: undefined
      }
      resolve_referral_code: { Args: { _code: string }; Returns: string }
      seed_demo_trip: { Args: { p_trip_id: string }; Returns: undefined }
      send_daily_digest: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      shares_trip_with: { Args: { _other: string }; Returns: boolean }
      shift_template_result_dates: {
        Args: { _result: Json; _start_date: string }
        Returns: Json
      }
      strip_template_result_dates: { Args: { _result: Json }; Returns: Json }
      sum_places_spend_last_day: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sync_booking_to_itinerary: {
        Args: { _attachment_id: string; _only_within_trip?: boolean }
        Returns: undefined
      }
      update_member_role: {
        Args: { _new_role: string; _target_user_id: string; _trip_id: string }
        Returns: Json
      }
      update_template_cache: {
        Args: { _plan_id: string; _slug: string }
        Returns: Json
      }
      user_has_feature: {
        Args: { _feature: string; _user_id: string }
        Returns: boolean
      }
      user_tier: { Args: { _user_id: string }; Returns: string }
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
