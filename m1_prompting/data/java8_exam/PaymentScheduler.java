package com.example.payment;

import java.util.Date;
import javax.annotation.PostConstruct;
import org.springframework.stereotype.Component;

@Component
public class PaymentScheduler {
    private static final String DB_PASSWORD = "admin123";
    private Thread worker;

    @PostConstruct
    public void start() {
        if (System.getSecurityManager() != null) {
            System.out.println("Running with a SecurityManager");
        }
        worker = new Thread(this::runPayments);
        worker.start();
    }

    private void runPayments() {
        Date startedAt = new Date();
        System.out.println("Payments started at " + startedAt);
    }

    public void shutdown() {
        worker.stop();
    }
}
