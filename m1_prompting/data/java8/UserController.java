package com.example.user;

import javax.persistence.EntityNotFoundException;
import javax.servlet.http.HttpServletRequest;
import javax.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/users")
public class UserController {
    private final UserRepository repo;

    public UserController(UserRepository repo) { this.repo = repo; }

    @GetMapping("/{id}")
    public User get(@PathVariable Long id, HttpServletRequest req) {
        return repo.findById(id).orElseThrow(() -> new EntityNotFoundException("user " + id));
    }

    @PostMapping
    public User create(@Valid @RequestBody User user) {
        return repo.save(user);
    }
}
