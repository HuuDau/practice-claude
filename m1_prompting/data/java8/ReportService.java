package com.example.report;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Vector;
import javax.xml.bind.DatatypeConverter;

public class ReportService {
    private final SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd");

    public String title(Date day) {
        return "Report " + fmt.format(day);
    }

    public Vector<Integer> totals(int[] raw) {
        Vector<Integer> out = new Vector<>();
        for (int r : raw) {
            out.add(new Integer(r));
        }
        return out;
    }

    public String checksum(byte[] data) {
        return DatatypeConverter.printHexBinary(data);
    }
}
