CREATE OR REPLACE FUNCTION market_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_name text;
BEGIN
 IF TG_OP='INSERT' THEN event_name := '提交预约';
 ELSIF NEW.dispute IS DISTINCT FROM OLD.dispute THEN event_name:='发起申诉';
 ELSIF NEW.ruling IS DISTINCT FROM OLD.ruling THEN event_name:='申诉处理 · '||NEW.ruling;
 ELSIF NEW.buyer_confirmed AND NOT OLD.buyer_confirmed THEN event_name:='买家确认交接';
 ELSIF NEW.seller_confirmed AND NOT OLD.seller_confirmed THEN event_name:='卖家确认交接';
 ELSIF NEW.status='ACCEPTED' AND OLD.status IS DISTINCT FROM NEW.status THEN event_name:='卖家接受预约';
 END IF;
 IF event_name IS NOT NULL THEN
 INSERT INTO "TradeEvent" ("appointmentId",label) VALUES(NEW.id,event_name);
 END IF;
 IF NEW.status IN ('CANCELLED','COMPLETED') AND NEW.status IS DISTINCT FROM OLD.status THEN
 INSERT INTO "TradeEvent" ("appointmentId",label) VALUES(NEW.id,CASE WHEN NEW.status='CANCELLED' THEN '预约取消' ELSE '交易完成' END);
 END IF;
 PERFORM pg_notify('market_updates', NEW.buyer_id);
 PERFORM pg_notify('market_updates', NEW.seller_id);
 RETURN NEW;
END $$;
